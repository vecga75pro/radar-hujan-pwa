import { getWibDateParts } from './time-wib';
import { HourlySnapshot, SnapshotSource } from './types';

export function extractSnapshotSource(
  snapshot: Pick<HourlySnapshot, 'sector_samples' | 'snapshot_source'>
): SnapshotSource {
  if (snapshot.snapshot_source) {
    return snapshot.snapshot_source;
  }
  const center = Array.isArray(snapshot.sector_samples)
    ? snapshot.sector_samples.find((s) => s.sector === 'CENTER') ?? snapshot.sector_samples[0]
    : undefined;
  return center?.snapshotSource ?? 'cron';
}

export interface HourlySnapshotGroup {
  key: string;
  location_key: string;
  wib_date: string;
  wib_hour: number;
  summaryLine: string;
  peakRainMm: number;
  count: number;
  items: HourlySnapshot[];
}

function getSourceOrderValue(date: string, hour: number): number {
  const [y, m, d] = date.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
  return Date.UTC(y, m - 1, d, hour, 0, 0);
}

/**
 * Mengelompokkan SELURUH snapshot (cron, manual_check_now, location_lock) per periode jam
 * tanpa membuang satu pun catatan:
 * - Grup jam diurutkan dari terbaru ke terlama (15.00 WIB, 14.00 WIB, dst.)
 * - Di dalam tiap grup, seluruh item diurutkan dari `checked_at` terbaru ke terlama
 * - Setiap grup disertai 1 baris kesimpulan periode (jumlah catatan, puncak, & tren vs jam sebelumnya)
 */
export function groupHourlySnapshotsByHour(
  rows: HourlySnapshot[],
  statusLabels?: Record<string, string>
): HourlySnapshotGroup[] {
  const map = new Map<string, HourlySnapshot[]>();

  for (const row of rows) {
    const key = `${row.location_key}__${row.wib_date}__${row.wib_hour}`;
    const list = map.get(key) ?? [];
    list.push({
      ...row,
      snapshot_source: extractSnapshotSource(row),
    });
    map.set(key, list);
  }

  const rawGroups = [...map.entries()].map(([key, items]) => {
    // Urutkan item di dalam grup dari checked_at terbaru ke terlama
    items.sort(
      (a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime()
    );
    const first = items[0];
    const peakRainMm = Number(
      Math.max(...items.map((i) => Number(i.center_rain_mm ?? 0)), 0).toFixed(2)
    );
    const peakItem =
      items.find((i) => Number(i.center_rain_mm ?? 0) === peakRainMm) ?? first;
    const peakStatusLabel =
      statusLabels?.[peakItem.status] ?? peakItem.status;

    return {
      key,
      location_key: first.location_key,
      wib_date: first.wib_date,
      wib_hour: first.wib_hour,
      sortScore: getSourceOrderValue(first.wib_date, first.wib_hour),
      peakRainMm,
      peakStatusLabel,
      count: items.length,
      items,
    };
  });

  // Urutkan grup jam dari terbaru ke terlama
  rawGroups.sort((a, b) => b.sortScore - a.sortScore);

  return rawGroups.map((g, idx) => {
    const prevGroup = rawGroups[idx + 1] ?? null;
    let trendPart = '';

    if (prevGroup) {
      const delta = g.peakRainMm - prevGroup.peakRainMm;
      const prevHourLabel = `${String(prevGroup.wib_hour).padStart(2, '0')}.00 WIB`;
      if (delta <= -0.1) {
        trendPart = ` · turun dari ${prevGroup.peakRainMm.toFixed(2)} mm (${prevHourLabel})`;
      } else if (delta >= 0.1) {
        trendPart = ` · naik dari ${prevGroup.peakRainMm.toFixed(2)} mm (${prevHourLabel})`;
      } else {
        trendPart = ` · stabil dibanding ${prevHourLabel}`;
      }
    }

    const summaryLine = `${g.count} catatan · puncak ${g.peakRainMm.toFixed(2)} mm (${g.peakStatusLabel})${trendPart}`;

    return {
      key: g.key,
      location_key: g.location_key,
      wib_date: g.wib_date,
      wib_hour: g.wib_hour,
      summaryLine,
      peakRainMm: g.peakRainMm,
      count: g.count,
      items: g.items,
    };
  });
}

export function formatActualClockWib(checkedAt: string): string {
  const d = new Date(checkedAt);
  if (Number.isNaN(d.getTime())) return '-';
  return `${getWibDateParts(d).formattedClock} WIB`;
}

/**
 * Menyusun 1 kalimat kesimpulan singkat perbandingan terhadap riwayat otomatis (`cron`) sebelumnya.
 */
export function buildPreviousCronComparisonText(
  snapshotsDesc: HourlySnapshot[]
): string | null {
  if (snapshotsDesc.length < 2) {
    return null;
  }

  const cronOnly = snapshotsDesc.filter(
    (s) => (s.snapshot_source ?? extractSnapshotSource(s)) === 'cron'
  );
  const pool = cronOnly.length >= 2 ? cronOnly : snapshotsDesc;

  const latest = pool[0];
  const previous = pool[1];
  if (!latest || !previous) return null;

  const latestMm = Number(latest.center_rain_mm ?? 0);
  const prevMm = Number(previous.center_rain_mm ?? 0);
  const delta = latestMm - prevMm;

  const prevHour = `${String(previous.wib_hour).padStart(2, '0')}.00 WIB`;
  const latestHour = `${String(latest.wib_hour).padStart(2, '0')}.00 WIB`;

  if (delta <= -0.1) {
    return `Turun dari ${prevMm.toFixed(2)} mm (${prevHour}) ke ${latestMm.toFixed(2)} mm (${latestHour}), tren meluruh.`;
  }
  if (delta >= 0.1) {
    return `Naik dari ${prevMm.toFixed(2)} mm (${prevHour}) ke ${latestMm.toFixed(2)} mm (${latestHour}), tren menguat.`;
  }
  return `Stabil dari ${prevMm.toFixed(2)} mm (${prevHour}) ke ${latestMm.toFixed(2)} mm (${latestHour}), tren stabil.`;
}
