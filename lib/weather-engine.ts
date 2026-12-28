import {
  formatSectorRingKey,
  generateRadarSamplePoints,
  getCanonicalBearingDeg,
  SECTOR_LABELS_ID,
  smallestAngleDiffDeg,
} from './geo';
import { formatEtaWindowWib, getWibDateParts } from './time-wib';
import {
  BmkgAuditMetadata,
  CloudTrend,
  HourlySnapshot,
  OriginSector,
  PointWeatherObservation,
  RadarAnalysisResult,
  RainIntensityBucket,
  SamplePoint,
  SnapDropAuditMetadata,
  WeatherStatus,
} from './types';

export const STATUS_SEVERITY: Record<WeatherStatus, number> = {
  none: 0,
  drizzle: 1,
  light_rain: 2,
  heavy_rain: 3,
  very_heavy_rain: 4,
  storm: 5,
};

export const STATUS_LABELS_ID: Record<WeatherStatus, string> = {
  none: 'Cerah / Berawan Aman',
  drizzle: 'Gerimis',
  light_rain: 'Hujan Ringan',
  heavy_rain: 'Hujan Lebat',
  very_heavy_rain: 'Hujan Sangat Lebat',
  storm: 'Badai Petir / Angin Kencang',
};

/**
 * SINGLE SOURCE OF TRUTH untuk intensitas hujan efektif (mm/jam)
 * digunakan serentak oleh: perhitungan `max_sector_rain_mm`, deteksi `origin_sector`,
 * klasifikasi bucket warna, dan node pada `RadarCompass`.
 */
export function computeEffectiveRainMm(
  sample: Pick<
    PointWeatherObservation,
    'sector' | 'precipitationMm' | 'nextHourPrecipitationMm' | 'humidityPct' | 'effectiveRainMm'
  >
): number {
  const cur = Number.isFinite(sample.precipitationMm) ? Math.max(0, sample.precipitationMm) : 0;
  const next = Number.isFinite(sample.nextHourPrecipitationMm)
    ? Math.max(0, sample.nextHourPrecipitationMm)
    : 0;

  if (sample.sector === 'CENTER') {
    const forecastWeight = next >= 1.2 && sample.humidityPct >= 82 ? next * 0.65 : 0;
    return Number(Math.max(cur, forecastWeight).toFixed(2));
  }

  return Number(Math.max(cur, next * 0.7).toFixed(2));
}

/**
 * SINGLE SOURCE OF TRUTH untuk bucket warna intensitas hujan pada radar.
 */
export function classifyRainBucket(effectiveRainMm: number): RainIntensityBucket {
  if (effectiveRainMm >= 10) return 'extreme';
  if (effectiveRainMm >= 5) return 'heavy';
  if (effectiveRainMm >= 1) return 'light';
  if (effectiveRainMm >= 0.15) return 'drizzle';
  return 'none';
}

export const RAIN_BUCKET_STYLE: Record<
  RainIntensityBucket,
  { fill: string; radius: number; label: string; pulse?: boolean }
> = {
  none: { fill: '#334155', radius: 3.5, label: 'Aman (< 0.15 mm)' },
  drizzle: { fill: '#22d3ee', radius: 4.5, label: 'Gerimis (0.15–1 mm)' },
  light: { fill: '#38bdf8', radius: 5.5, label: 'Hujan Ringan (1–5 mm)' },
  heavy: { fill: '#fbbf24', radius: 6.5, label: 'Hujan Lebat (5–10 mm)', pulse: true },
  extreme: { fill: '#fb7185', radius: 7.5, label: 'Sangat Lebat / Badai', pulse: true },
};

export function resolveSampleRainBucket(sample: PointWeatherObservation): {
  effectiveRainMm: number;
  rainBucket: RainIntensityBucket;
} {
  const effectiveRainMm =
    typeof sample.effectiveRainMm === 'number' && Number.isFinite(sample.effectiveRainMm)
      ? sample.effectiveRainMm
      : computeEffectiveRainMm(sample);
  const rainBucket = sample.rainBucket ?? classifyRainBucket(effectiveRainMm);
  return { effectiveRainMm, rainBucket };
}

interface OpenMeteoSingleResponse {
  current?: {
    time: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    wind_gusts_10m?: number;
  };
  hourly?: {
    time?: string[];
    precipitation?: number[];
    weather_code?: number[];
  };
}

/**
 * Mengambil observasi cuaca 17 titik sekaligus (1 pusat + 8 arah x 15km & 30km)
 * dalam SATU panggilan HTTP batch ke Open-Meteo (0 token AI, gratis).
 */
export async function fetchOpenMeteoBatch(
  centerLat: number,
  centerLon: number,
  now: Date = new Date()
): Promise<PointWeatherObservation[]> {
  const samplePoints = generateRadarSamplePoints(centerLat, centerLon);
  const latitudes = samplePoints.map((p) => p.lat).join(',');
  const longitudes = samplePoints.map((p) => p.lon).join(',');

  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${latitudes}` +
    `&longitude=${longitudes}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m` +
    `&hourly=precipitation,weather_code` +
    `&forecast_days=2` +
    `&timezone=Asia%2FJakarta`;

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Open-Meteo HTTP ${response.status}`);
  }

  const rawData = (await response.json()) as
    | OpenMeteoSingleResponse
    | OpenMeteoSingleResponse[];
  const list = Array.isArray(rawData) ? rawData : [rawData];

  const { wibDate, wibHour } = getWibDateParts(now);
  const nextHourPrefix = `${wibDate}T${String((wibHour + 1) % 24).padStart(2, '0')}:00`;

  return samplePoints.map((point: SamplePoint, idx: number): PointWeatherObservation => {
    const item = list[idx] ?? list[0] ?? {};
    const cur = item.current ?? { time: '' };

    let nextHourPrecip = 0;
    const hourlyTimes = item.hourly?.time ?? [];
    const hourlyPrecip = item.hourly?.precipitation ?? [];
    const nextIdx = hourlyTimes.findIndex((t) => t.startsWith(nextHourPrefix));
    if (nextIdx >= 0 && typeof hourlyPrecip[nextIdx] === 'number') {
      nextHourPrecip = hourlyPrecip[nextIdx];
    } else if (hourlyPrecip.length > wibHour + 1) {
      nextHourPrecip = Number(hourlyPrecip[wibHour + 1] ?? 0);
    }

    const baseSample: PointWeatherObservation = {
      ...point,
      bearingDeg: getCanonicalBearingDeg(point.sector),
      tempC: Number((cur.temperature_2m ?? 0).toFixed(1)),
      humidityPct: Math.round(cur.relative_humidity_2m ?? 0),
      precipitationMm: Number((cur.precipitation ?? 0).toFixed(2)),
      nextHourPrecipitationMm: Number(nextHourPrecip.toFixed(2)),
      weatherCode: Math.round(cur.weather_code ?? 0),
      windSpeedKmh: Number((cur.wind_speed_10m ?? 0).toFixed(1)),
      windDirectionDeg: Math.round(cur.wind_direction_10m ?? 0),
      windGustsKmh: Number((cur.wind_gusts_10m ?? 0).toFixed(1)),
    };

    const effectiveRainMm = computeEffectiveRainMm(baseSample);
    return {
      ...baseSample,
      effectiveRainMm,
      rainBucket: classifyRainBucket(effectiveRainMm),
    };
  });
}

/**
 * Klasifikasi deterministik status hujan berdasarkan curah hujan efektif (mm/jam),
 * kode cuaca WMO, dan kecepatan gust angin.
 *
 * Batas minimum keras: `effectiveRainMm >= 0.15` mm/jam (selaras dengan legenda peta vektor).
 * Kode gerimis/hujan (termasuk weatherCode 51/53/55) TIDAK boleh mem-bypass ambang ini;
 * nilai trace/virga seperti 0.03 mm/jam diklasifikasikan sebagai 'none' (aman/berawan).
 */
export function classifyWeatherStatus(
  rainMm: number,
  weatherCode: number,
  gustKmh: number
): WeatherStatus {
  if (!Number.isFinite(rainMm) || rainMm < 0.15) {
    return 'none';
  }

  const isThunderCode = weatherCode === 95 || weatherCode === 96 || weatherCode === 99;
  if (isThunderCode && rainMm >= 0.4) {
    return 'storm';
  }
  if (rainMm >= 10 && gustKmh >= 45) {
    return 'storm';
  }
  if (rainMm >= 15 || weatherCode === 99) {
    return 'very_heavy_rain';
  }
  if (rainMm >= 5.0 || weatherCode === 65 || weatherCode === 82) {
    return 'heavy_rain';
  }
  if (rainMm >= 1.0 || weatherCode === 61 || weatherCode === 63 || weatherCode === 80 || weatherCode === 81) {
    return 'light_rain';
  }
  return 'drizzle';
}

/**
 * Membandingkan siklus saat ini dengan snapshot 1 jam sebelumnya (untuk location_key yang sama)
 * guna mendeteksi pertumbuhan ('growing') atau peluruhan ('decaying') sel awan hujan.
 */
export function detectCloudTrend(
  samples: PointWeatherObservation[],
  previousSnapshot: Pick<
    HourlySnapshot,
    'center_rain_mm' | 'max_sector_rain_mm' | 'humidity_pct' | 'sector_samples'
  > | null
): CloudTrend {
  if (!previousSnapshot) {
    const currentAvg =
      samples.reduce((acc, s) => acc + s.precipitationMm, 0) / Math.max(1, samples.length);
    const nextAvg =
      samples.reduce((acc, s) => acc + s.nextHourPrecipitationMm, 0) / Math.max(1, samples.length);
    if (nextAvg - currentAvg >= 0.35) return 'growing';
    if (currentAvg - nextAvg >= 0.35) return 'decaying';
    return 'stable';
  }

  const currentMax = Math.max(...samples.map((s) => s.precipitationMm), 0);
  const prevMax = Math.max(
    Number(previousSnapshot.max_sector_rain_mm ?? 0),
    Number(previousSnapshot.center_rain_mm ?? 0)
  );

  const prevSamples = Array.isArray(previousSnapshot.sector_samples)
    ? previousSnapshot.sector_samples
    : [];
  const currentWetCount = samples.filter((s) => s.precipitationMm >= 0.3).length;
  const prevWetCount = prevSamples.filter((s) => (s.precipitationMm ?? 0) >= 0.3).length;

  const center = samples[0];
  const humidityDelta =
    center && typeof previousSnapshot.humidity_pct === 'number'
      ? center.humidityPct - previousSnapshot.humidity_pct
      : 0;

  if (
    currentMax - prevMax >= 0.4 ||
    (currentWetCount - prevWetCount >= 2 && humidityDelta >= 2) ||
    (currentMax >= 0.3 && humidityDelta >= 5)
  ) {
    return 'growing';
  }

  if (prevMax - currentMax >= 0.4 || prevWetCount - currentWetCount >= 3) {
    return 'decaying';
  }

  return 'stable';
}

/**
 * Guardrail audit snap-drop:
 * Mendeteksi penurunan drastis dari hujan lebat (>= 5.0 mm/jam atau status >= heavy_rain)
 * menuju sangat rendah (<= 0.1 mm/jam, termasuk 0.03 mm/jam) dalam rentang 1–2 jam terakhir.
 */
export function detectRainSnapDrop(params: {
  currentCenterRainMm: number;
  recentSnapshots: Array<
    Pick<HourlySnapshot, 'checked_at' | 'center_rain_mm' | 'status'>
  >;
  now: Date;
}): SnapDropAuditMetadata {
  const { currentCenterRainMm, recentSnapshots, now } = params;
  const noAlert: SnapDropAuditMetadata = {
    detected: false,
    previousCheckedAt: null,
    previousRainMm: null,
    previousStatus: null,
    currentRainMm: Number(currentCenterRainMm.toFixed(2)),
    elapsedHours: null,
    note: null,
  };

  if (currentCenterRainMm > 0.1 || recentSnapshots.length === 0) {
    return noAlert;
  }

  for (const prev of recentSnapshots) {
    const prevTimeMs = new Date(prev.checked_at).getTime();
    if (!Number.isFinite(prevTimeMs)) continue;

    const elapsedHours = (now.getTime() - prevTimeMs) / (60 * 60 * 1000);
    // Hanya evaluasi dalam jendela 0.25–2.5 jam (mencakup siklus 1–2 jam)
    if (elapsedHours < 0.25 || elapsedHours > 2.5) continue;

    const prevRain = Number(prev.center_rain_mm ?? 0);
    const wasHeavy =
      prevRain >= 5.0 ||
      prev.status === 'heavy_rain' ||
      prev.status === 'very_heavy_rain' ||
      prev.status === 'storm';

    if (wasHeavy) {
      const roundedHours = Number(elapsedHours.toFixed(1));
      const note =
        `Audit snap-drop: potensi lag/under-estimation model grid — curah hujan turun drastis ` +
        `dari ${prevRain.toFixed(2)} mm/jam (${STATUS_LABELS_ID[prev.status]}) ke ${currentCenterRainMm.toFixed(2)} mm/jam dalam ${roundedHours} jam.`;

      return {
        detected: true,
        previousCheckedAt: prev.checked_at,
        previousRainMm: Number(prevRain.toFixed(2)),
        previousStatus: prev.status,
        currentRainMm: Number(currentCenterRainMm.toFixed(2)),
        elapsedHours: roundedHours,
        note,
      };
    }
  }

  return noAlert;
}

interface ApproachingThreat {
  sample: PointWeatherObservation;
  effectiveRainMm: number;
  projectedRainMm: number;
  projectedStatus: WeatherStatus;
  closingSpeedKmh: number;
  etaMinMinutes: number;
  etaMaxMinutes: number;
  score: number;
}

/**
 * Inti analisis radar deterministik 0-token AI:
 * - Memeriksa curah hujan langsung di titik pusat (CENTER_0)
 * - Satu sumber kebenaran: enrich `effectiveRainMm` & `rainBucket` pada seluruh 17 titik
 * - Memproyeksikan vektor angin dari 16 titik cincin 15 km & 30 km menuju pusat
 * - Memisahkan label ring/bucket (misal W_15) dari jarak/tren
 * - Saat hujan di pusat sudah aktif, TIDAK menampilkan ETA kedatangan berjam-jam ke depan
 * - Menyertakan guardrail audit snap-drop & metadata BMKG mentah pada `CENTER_0`
 */
export function analyzeRadarSnapshot(params: {
  samples: PointWeatherObservation[];
  previousSnapshot: (Pick<
    HourlySnapshot,
    'center_rain_mm' | 'max_sector_rain_mm' | 'humidity_pct' | 'sector_samples'
  > & Partial<Pick<HourlySnapshot, 'checked_at' | 'status'>>) | null;
  recentSnapshots?: Array<
    Pick<HourlySnapshot, 'checked_at' | 'center_rain_mm' | 'status'>
  >;
  bmkgWarning: string | null;
  bmkgMeta?: BmkgAuditMetadata | null;
  locationLabel: string;
  now?: Date;
}): RadarAnalysisResult {
  const {
    samples,
    previousSnapshot,
    recentSnapshots,
    bmkgWarning,
    bmkgMeta = null,
    locationLabel,
    now = new Date(),
  } = params;

  if (!samples[0]) {
    throw new Error('Titik pusat observasi kosong.');
  }

  // Normalisasi & perkaya seluruh titik sampel dengan SINGLE SOURCE OF TRUTH
  const enrichedSamples: PointWeatherObservation[] = samples.map((s) => {
    const bearingDeg = getCanonicalBearingDeg(s.sector);
    const id = formatSectorRingKey(s.sector, s.distanceKm);
    const effectiveRainMm = computeEffectiveRainMm(s);
    const rainBucket = classifyRainBucket(effectiveRainMm);
    return {
      ...s,
      id,
      bearingDeg,
      effectiveRainMm,
      rainBucket,
    };
  });

  const center = enrichedSamples[0];
  const ringSamples = enrichedSamples.slice(1);
  const cloudTrend = detectCloudTrend(enrichedSamples, previousSnapshot);

  // max_sector_rain_mm dihitung dari array & nilai effectiveRainMm YANG SAMA dengan node peta vektor
  const maxSectorRainMm = Number(
    Math.max(...ringSamples.map((s) => s.effectiveRainMm ?? 0), 0).toFixed(2)
  );

  // Evaluasi status langsung di titik pusat (CENTER_0)
  const centerEffectiveRain = center.effectiveRainMm ?? 0;
  const centerStatus = classifyWeatherStatus(
    centerEffectiveRain,
    center.weatherCode,
    center.windGustsKmh
  );
  const isCenterRaining = centerEffectiveRain >= 0.15 && centerStatus !== 'none';

  // Guardrail snap-drop (bandingkan terhadap snapshot 1-2 jam terakhir)
  const historyForSnapDrop =
    recentSnapshots && recentSnapshots.length > 0
      ? recentSnapshots
      : previousSnapshot && 'checked_at' in previousSnapshot && previousSnapshot.checked_at && previousSnapshot.status
        ? [
            {
              checked_at: previousSnapshot.checked_at,
              center_rain_mm: previousSnapshot.center_rain_mm,
              status: previousSnapshot.status,
            },
          ]
        : [];
  const snapDropMeta = detectRainSnapDrop({
    currentCenterRainMm: center.precipitationMm,
    recentSnapshots: historyForSnapDrop,
    now,
  });

  // Cari ancaman sel hujan dari cincin 15 km dan 30 km yang bergerak MENUJU pusat
  const threats: ApproachingThreat[] = [];

  for (const sample of ringSamples) {
    const activeRain = sample.effectiveRainMm ?? 0;
    const cellStatusRaw = classifyWeatherStatus(
      activeRain,
      sample.weatherCode,
      sample.windGustsKmh
    );
    if (cellStatusRaw === 'none' && activeRain < 0.15) {
      continue;
    }

    const diffAtSample = smallestAngleDiffDeg(sample.windDirectionDeg, sample.bearingDeg);
    const diffAtCenter = smallestAngleDiffDeg(center.windDirectionDeg, sample.bearingDeg);
    const effectiveAngleDiff = diffAtSample * 0.65 + diffAtCenter * 0.35;

    const maxConeDeg = sample.distanceKm === 15 ? 58 : 48;
    if (effectiveAngleDiff > maxConeDeg) {
      const isCalmLocalExpansion =
        sample.distanceKm === 15 &&
        sample.windSpeedKmh < 6 &&
        cloudTrend === 'growing' &&
        activeRain >= 2.0 &&
        effectiveAngleDiff <= 75;
      if (!isCalmLocalExpansion) {
        continue;
      }
    }

    const avgWindSpeed = sample.windSpeedKmh * 0.65 + center.windSpeedKmh * 0.35;
    const cosFactor = Math.max(0.25, Math.cos((effectiveAngleDiff * Math.PI) / 180));
    const closingSpeedKmh = Number(Math.max(4, avgWindSpeed * cosFactor).toFixed(1));

    const etaMinutes = (sample.distanceKm / closingSpeedKmh) * 60;
    if (etaMinutes > 210) {
      continue;
    }

    const distanceAttenuation = sample.distanceKm === 15 ? 0.9 : 0.75;
    const trendMultiplier =
      cloudTrend === 'growing' ? 1.15 : cloudTrend === 'decaying' ? 0.75 : 1.0;

    const projectedRainMm = Number(
      (activeRain * distanceAttenuation * trendMultiplier).toFixed(2)
    );
    const projectedStatus = classifyWeatherStatus(
      projectedRainMm,
      sample.weatherCode,
      Math.max(sample.windGustsKmh * distanceAttenuation, center.windGustsKmh)
    );

    if (projectedStatus === 'none') {
      continue;
    }

    const etaMinMinutes = Math.max(5, Math.round(etaMinutes * 0.8));
    const etaMaxMinutes = Math.max(etaMinMinutes + 15, Math.round(etaMinutes * 1.2 + 10));
    const severity = STATUS_SEVERITY[projectedStatus];
    const score = severity * 100 - etaMinutes * 0.4 + projectedRainMm * 2;

    threats.push({
      sample,
      effectiveRainMm: activeRain,
      projectedRainMm,
      projectedStatus,
      closingSpeedKmh,
      etaMinMinutes,
      etaMaxMinutes,
      score,
    });
  }

  threats.sort((a, b) => b.score - a.score);
  const topThreat = threats[0] ?? null;

  let finalStatus: WeatherStatus = centerStatus;
  let etaWindow: string | null = null;
  let originSector: OriginSector | null = isCenterRaining ? 'CENTER' : null;
  let originDistKm: 0 | 15 | 30 = 0;
  let originRingKey: string | null = isCenterRaining ? 'CENTER_0' : null;
  let representativeWindKmh = center.windSpeedKmh;
  let representativeWindDeg = center.windDirectionDeg;
  let representativeGustKmh = center.windGustsKmh;
  let strongerPeakNote: string | null = null;

  if (isCenterRaining) {
    // Aturan konsistensi: saat hujan di titik pusat (CENTER_0) sudah aktif,
    // JANGAN tampilkan ETA kedatangan berjam-jam ke depan seolah hujan belum mulai!
    etaWindow = null;
    originSector = 'CENTER';
    originDistKm = 0;
    originRingKey = 'CENTER_0';

    if (
      topThreat &&
      STATUS_SEVERITY[topThreat.projectedStatus] > STATUS_SEVERITY[centerStatus]
    ) {
      finalStatus = topThreat.projectedStatus;
      strongerPeakNote =
        `Potensi puncak berikutnya (${STATUS_LABELS_ID[topThreat.projectedStatus]}) ` +
        `terpantau di ring ${topThreat.sample.id} (${SECTOR_LABELS_ID[topThreat.sample.sector]}, ${topThreat.sample.distanceKm} km).`;
      representativeWindKmh = Number(
        Math.max(center.windSpeedKmh, topThreat.sample.windSpeedKmh).toFixed(1)
      );
      representativeWindDeg = topThreat.sample.windDirectionDeg;
      representativeGustKmh = Number(
        Math.max(center.windGustsKmh, topThreat.sample.windGustsKmh).toFixed(1)
      );
    }
  } else if (
    topThreat &&
    STATUS_SEVERITY[topThreat.projectedStatus] > STATUS_SEVERITY[centerStatus]
  ) {
    finalStatus = topThreat.projectedStatus;
    etaWindow = formatEtaWindowWib(now, topThreat.etaMinMinutes, topThreat.etaMaxMinutes);
    originSector = topThreat.sample.sector;
    originDistKm = topThreat.sample.distanceKm;
    originRingKey = topThreat.sample.id;
    representativeWindKmh = Number(
      Math.max(center.windSpeedKmh, topThreat.sample.windSpeedKmh).toFixed(1)
    );
    representativeWindDeg = topThreat.sample.windDirectionDeg;
    representativeGustKmh = Number(
      Math.max(center.windGustsKmh, topThreat.sample.windGustsKmh).toFixed(1)
    );
  }

  // Sematkan metadata audit BMKG & snap-drop pada node CENTER_0 di sector_samples
  // agar jejak historis tersimpan utuh di Supabase tanpa migrasi kolom baru
  enrichedSamples[0] = {
    ...enrichedSamples[0],
    ...(bmkgMeta ? { bmkgMeta } : {}),
    snapDropMeta,
  };

  const summaryText = buildDeterministicSummaryText({
    locationLabel,
    finalStatus,
    centerStatus,
    isCenterRaining,
    etaWindow,
    originSector,
    originDistKm,
    originRingKey,
    strongerPeakNote,
    windKmh: representativeWindKmh,
    gustKmh: representativeGustKmh,
    tempC: center.tempC,
    humidityPct: center.humidityPct,
    centerRainMm: center.precipitationMm,
    maxSectorRainMm,
    cloudTrend,
    bmkgWarning,
    snapDropMeta,
  });

  return {
    status: finalStatus,
    etaWindow,
    isCenterRaining,
    windKmh: representativeWindKmh,
    windDeg: representativeWindDeg,
    gustKmh: representativeGustKmh,
    tempC: center.tempC,
    humidityPct: center.humidityPct,
    centerRainMm: center.precipitationMm,
    maxSectorRainMm,
    originSector,
    originDistKm,
    originRingKey,
    cloudTrend,
    bmkgWarning,
    bmkgMeta,
    snapDropMeta,
    summaryText,
    samples: enrichedSamples,
  };
}

function buildDeterministicSummaryText(input: {
  locationLabel: string;
  finalStatus: WeatherStatus;
  centerStatus: WeatherStatus;
  isCenterRaining: boolean;
  etaWindow: string | null;
  originSector: OriginSector | null;
  originDistKm: 0 | 15 | 30;
  originRingKey: string | null;
  strongerPeakNote: string | null;
  windKmh: number;
  gustKmh: number;
  tempC: number;
  humidityPct: number;
  centerRainMm: number;
  maxSectorRainMm: number;
  cloudTrend: CloudTrend;
  bmkgWarning: string | null;
  snapDropMeta: SnapDropAuditMetadata;
}): string {
  const trendPhrase =
    input.cloudTrend === 'growing'
      ? 'Sel awan terpantau tumbuh/menguat dibanding 1 jam lalu.'
      : input.cloudTrend === 'decaying'
        ? 'Intensitas awan cenderung meluruh dibanding 1 jam lalu.'
        : 'Pola awan relatif stabil.';

  const snapDropNote = input.snapDropMeta.detected && input.snapDropMeta.note
    ? ` [${input.snapDropMeta.note}]`
    : '';
  const bmkgNote = input.bmkgWarning ? ` Info BMKG: ${input.bmkgWarning}` : '';

  if (input.finalStatus === 'none') {
    const distantNote =
      input.maxSectorRainMm >= 0.15
        ? ` Terdeteksi hujan lokal (maks ${input.maxSectorRainMm} mm) di grid 17 titik, namun arah angin (${input.windKmh} km/jam) tidak mengarah ke ${input.locationLabel}.`
        : ' Tidak ada sel hujan signifikan pada estimasi grid 17 titik radius 30 km.';
    return `Kondisi ${input.locationLabel} aman (${input.tempC}°C, kelembapan ${input.humidityPct}%).${distantNote} ${trendPhrase}${snapDropNote}${bmkgNote}`;
  }

  const statusLabel = STATUS_LABELS_ID[input.finalStatus];

  if (input.isCenterRaining || input.originSector === 'CENTER' || input.originDistKm === 0) {
    const peakText = input.strongerPeakNote ? ` ${input.strongerPeakNote}` : '';
    return `${statusLabel} (${input.centerRainMm} mm/jam) sedang berlangsung di ${input.locationLabel} (CENTER_0). Angin ${input.windKmh} km/jam (gust ${input.gustKmh} km/jam).${peakText} ${trendPhrase}${snapDropNote}${bmkgNote}`;
  }

  const sectorName = input.originSector ? SECTOR_LABELS_ID[input.originSector] : 'sekitar';
  const ringLabel = input.originRingKey ? ` [${input.originRingKey}]` : '';

  return `Peringatan ${statusLabel} bergerak dari sektor ${sectorName}${ringLabel} (jarak ${input.originDistKm} km) menuju ${input.locationLabel} dengan angin ${input.windKmh} km/jam. Estimasi tiba ${input.etaWindow ?? '-'}. ${trendPhrase}${snapDropNote}${bmkgNote}`;
}
