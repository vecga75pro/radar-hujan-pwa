import { SECTOR_LABELS_ID } from './geo';
import { getSupabaseAdmin } from './supabase';
import { getYesterdayWibDate } from './time-wib';
import { HourlySnapshot, OriginSector, WeatherStatus } from './types';
import { STATUS_LABELS_ID, STATUS_SEVERITY } from './weather-engine';

/**
 * Mengagregasi snapshot 24 jam dari tanggal kemarin (WIB) ke tabel `daily_summary`
 * secara terpisah per `location_key` ('home' vs 'travel_<lat>_<lon>'),
 * lalu memanggil RPC `cleanup_old_hourly_snapshots()`.
 */
export async function aggregateYesterdayAndCleanup(now: Date = new Date()): Promise<{
  summaryDate: string;
  upsertedLocations: number;
  cleanedSnapshots: number;
}> {
  const supabase = getSupabaseAdmin();
  const targetDate = getYesterdayWibDate(now);

  const { data: rows, error } = await supabase
    .from('hourly_snapshots')
    .select('*')
    .eq('wib_date', targetDate)
    .order('wib_hour', { ascending: true });

  if (error) {
    throw new Error(`Gagal membaca hourly_snapshots untuk agregasi: ${error.message}`);
  }

  const snapshots = (rows ?? []) as HourlySnapshot[];
  const byLocation = new Map<string, HourlySnapshot[]>();

  for (const snap of snapshots) {
    const group = byLocation.get(snap.location_key) ?? [];
    group.push(snap);
    byLocation.set(snap.location_key, group);
  }

  let upsertedLocations = 0;

  for (const [locationKey, locSnapshots] of byLocation.entries()) {
    if (locSnapshots.length === 0) continue;

    const statusFreq = new Map<WeatherStatus, number>();
    const sectorFreq = new Map<OriginSector, number>();

    let maxStatus: WeatherStatus = 'none';
    let totalRainMm = 0;
    let maxRainMm = 0;
    let maxWindKmh = 0;
    let tempSum = 0;
    let tempCount = 0;
    let humSum = 0;
    let humCount = 0;
    let rainHoursCount = 0;
    let peakRainHourWib: number | null = null;
    let peakRainValue = -1;

    for (const s of locSnapshots) {
      statusFreq.set(s.status, (statusFreq.get(s.status) ?? 0) + 1);
      if (STATUS_SEVERITY[s.status] > STATUS_SEVERITY[maxStatus]) {
        maxStatus = s.status;
      }

      const effectiveRain = Math.max(
        Number(s.center_rain_mm ?? 0),
        s.status !== 'none' ? Number(s.max_sector_rain_mm ?? 0) * 0.5 : 0
      );
      totalRainMm += Number(s.center_rain_mm ?? 0);

      if (effectiveRain > maxRainMm) {
        maxRainMm = effectiveRain;
      }

      if (s.status !== 'none' || Number(s.center_rain_mm ?? 0) >= 0.2) {
        rainHoursCount += 1;
        if (effectiveRain > peakRainValue) {
          peakRainValue = effectiveRain;
          peakRainHourWib = s.wib_hour;
        }
        if (s.origin_sector) {
          sectorFreq.set(s.origin_sector, (sectorFreq.get(s.origin_sector) ?? 0) + 1);
        }
      }

      if (Number(s.wind_kmh ?? 0) > maxWindKmh) {
        maxWindKmh = Number(s.wind_kmh ?? 0);
      }

      if (typeof s.temp_c === 'number' && Number.isFinite(Number(s.temp_c))) {
        tempSum += Number(s.temp_c);
        tempCount += 1;
      }

      if (typeof s.humidity_pct === 'number' && Number.isFinite(Number(s.humidity_pct))) {
        humSum += Number(s.humidity_pct);
        humCount += 1;
      }
    }

    // Dominant status (prioritaskan status hujan bila ada minimal 2 jam hujan, jika tidak ambil frekuensi tertinggi)
    const dominantStatus =
      [...statusFreq.entries()].sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return STATUS_SEVERITY[b[0]] - STATUS_SEVERITY[a[0]];
      })[0]?.[0] ?? 'none';

    const dominantOriginSector =
      [...sectorFreq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const locationLabel = locSnapshots[locSnapshots.length - 1].location_label || 'Rumah';
    const avgTempC = tempCount > 0 ? Number((tempSum / tempCount).toFixed(1)) : null;
    const avgHumidityPct = humCount > 0 ? Math.round(humSum / humCount) : null;

    const peakHourLabel =
      peakRainHourWib !== null ? `puncak jam ${String(peakRainHourWib).padStart(2, '0')}.00 WIB` : 'tanpa hujan signifikan';
    const originLabel = dominantOriginSector
      ? `arah dominan ${SECTOR_LABELS_ID[dominantOriginSector]}`
      : 'kondisi stabil';

    const summaryNote =
      rainHoursCount > 0
        ? `${rainHoursCount} jam berpotensi/terjadi hujan (maks ${ STATUS_LABELS_ID[maxStatus] }, ${maxRainMm.toFixed(1)} mm), ${peakHourLabel}, ${originLabel}.`
        : `Cuaca harian dominan aman/cerah berawan sepanjang ${locSnapshots.length} siklus pantauan.`;

    const { error: upsertErr } = await supabase.from('daily_summary').upsert(
      {
        summary_date: targetDate,
        location_key: locationKey,
        location_label: locationLabel,
        dominant_status: dominantStatus,
        max_status: maxStatus,
        total_rain_mm: Number(totalRainMm.toFixed(2)),
        max_rain_mm: Number(maxRainMm.toFixed(2)),
        max_wind_kmh: Number(maxWindKmh.toFixed(1)),
        avg_temp_c: avgTempC,
        avg_humidity_pct: avgHumidityPct,
        rain_hours_count: rainHoursCount,
        peak_rain_hour_wib: peakRainHourWib,
        dominant_origin_sector: dominantOriginSector,
        snapshots_count: locSnapshots.length,
        summary_note: summaryNote,
      },
      { onConflict: 'summary_date,location_key' }
    );

    if (!upsertErr) {
      upsertedLocations += 1;
    }
  }

  // Panggil RPC cleanup_old_hourly_snapshots() sesuai spesifikasi arsitektur
  const { data: cleanedData, error: rpcError } = await supabase.rpc(
    'cleanup_old_hourly_snapshots'
  );

  const cleanedSnapshots = !rpcError && typeof cleanedData === 'number' ? cleanedData : 0;

  return {
    summaryDate: targetDate,
    upsertedLocations,
    cleanedSnapshots,
  };
}
