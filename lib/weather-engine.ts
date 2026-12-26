import {
  generateRadarSamplePoints,
  SECTOR_LABELS_ID,
  smallestAngleDiffDeg,
} from './geo';
import { formatEtaWindowWib, getWibDateParts } from './time-wib';
import {
  CloudTrend,
  HourlySnapshot,
  OriginSector,
  PointWeatherObservation,
  RadarAnalysisResult,
  SamplePoint,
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

    return {
      ...point,
      tempC: Number((cur.temperature_2m ?? 0).toFixed(1)),
      humidityPct: Math.round(cur.relative_humidity_2m ?? 0),
      precipitationMm: Number((cur.precipitation ?? 0).toFixed(2)),
      nextHourPrecipitationMm: Number(nextHourPrecip.toFixed(2)),
      weatherCode: Math.round(cur.weather_code ?? 0),
      windSpeedKmh: Number((cur.wind_speed_10m ?? 0).toFixed(1)),
      windDirectionDeg: Math.round(cur.wind_direction_10m ?? 0),
      windGustsKmh: Number((cur.wind_gusts_10m ?? 0).toFixed(1)),
    };
  });
}

/**
 * Klasifikasi deterministik status hujan berdasarkan curah hujan (mm/jam),
 * kode cuaca WMO, dan kecepatan gust angin.
 */
export function classifyWeatherStatus(
  rainMm: number,
  weatherCode: number,
  gustKmh: number
): WeatherStatus {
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
  if (rainMm >= 0.15 || weatherCode === 51 || weatherCode === 53 || weatherCode === 55 || isThunderCode) {
    return 'drizzle';
  }
  return 'none';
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
    // Jika belum ada snapshot 1 jam sebelumnya, gunakan perbandingan prakiraan 1 jam ke depan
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

interface ApproachingThreat {
  sample: PointWeatherObservation;
  projectedRainMm: number;
  projectedStatus: WeatherStatus;
  closingSpeedKmh: number;
  etaMinMinutes: number;
  etaMaxMinutes: number;
  score: number;
}

/**
 * Inti analisis radar deterministik 0-token AI:
 * - Memeriksa curah hujan langsung di titik pusat
 * - Memproyeksikan vektor angin dari 16 titik cincin 15 km & 30 km menuju pusat
 * - Menghitung ETA kedatangan hujan (`xx.xx–xx.xx WIB`) dan merakit `summary_text`
 */
export function analyzeRadarSnapshot(params: {
  samples: PointWeatherObservation[];
  previousSnapshot: Pick<
    HourlySnapshot,
    'center_rain_mm' | 'max_sector_rain_mm' | 'humidity_pct' | 'sector_samples'
  > | null;
  bmkgWarning: string | null;
  locationLabel: string;
  now?: Date;
}): RadarAnalysisResult {
  const { samples, previousSnapshot, bmkgWarning, locationLabel, now = new Date() } = params;
  const center = samples[0];
  if (!center) {
    throw new Error('Titik pusat observasi kosong.');
  }

  const ringSamples = samples.slice(1);
  const cloudTrend = detectCloudTrend(samples, previousSnapshot);
  const maxSectorRainMm = Number(
    Math.max(...ringSamples.map((s) => Math.max(s.precipitationMm, s.nextHourPrecipitationMm * 0.7)), 0).toFixed(2)
  );

  // Evaluasi status langsung di titik pusat saat ini
  const centerEffectiveRain = Math.max(
    center.precipitationMm,
    center.nextHourPrecipitationMm >= 1.2 && center.humidityPct >= 82
      ? center.nextHourPrecipitationMm * 0.65
      : 0
  );
  const centerStatus = classifyWeatherStatus(
    centerEffectiveRain,
    center.weatherCode,
    center.windGustsKmh
  );

  // Cari ancaman sel hujan dari cincin 15 km dan 30 km yang bergerak MENUJU pusat
  // Catatan meteorologi: windDirectionDeg adalah arah ASAL angin bertiup.
  // Jika sel hujan berada di bearing B dari pusat, dan angin bertiup DARI arah B (windDirectionDeg ~ B),
  // maka angin membawa awan hujan dari titik sampel lurus menuju titik pusat!
  const threats: ApproachingThreat[] = [];

  for (const sample of ringSamples) {
    const activeRain = Math.max(
      sample.precipitationMm,
      sample.nextHourPrecipitationMm * 0.75
    );
    const cellStatusRaw = classifyWeatherStatus(
      activeRain,
      sample.weatherCode,
      sample.windGustsKmh
    );
    if (cellStatusRaw === 'none' && activeRain < 0.2) {
      continue;
    }

    // Gunakan vektor angin rata-rata antara titik sel hujan dan titik pusat
    const diffAtSample = smallestAngleDiffDeg(sample.windDirectionDeg, sample.bearingDeg);
    const diffAtCenter = smallestAngleDiffDeg(center.windDirectionDeg, sample.bearingDeg);
    const effectiveAngleDiff = diffAtSample * 0.65 + diffAtCenter * 0.35;

    // Sudut kerucut tangkapan (58 derajat untuk 15 km, 48 derajat untuk 30 km)
    const maxConeDeg = sample.distanceKm === 15 ? 58 : 48;
    if (effectiveAngleDiff > maxConeDeg) {
      // Pengecualian: awan tumbuh sangat dekat (15km) dengan angin tenang dapat melebar ke pusat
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
    // Abaikan jika waktu tempuh > 3,5 jam (awan kemungkinan besar sudah berubah/luruh)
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
    // Prioritaskan keparahan tinggi dan waktu kedatangan lebih dekat
    const score = severity * 100 - etaMinutes * 0.4 + projectedRainMm * 2;

    threats.push({
      sample,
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
  let originSector: OriginSector | null = centerStatus !== 'none' ? 'CENTER' : null;
  let originDistKm: 0 | 15 | 30 = 0;
  let representativeWindKmh = center.windSpeedKmh;
  let representativeWindDeg = center.windDirectionDeg;
  let representativeGustKmh = center.windGustsKmh;

  if (
    topThreat &&
    STATUS_SEVERITY[topThreat.projectedStatus] > STATUS_SEVERITY[centerStatus]
  ) {
    finalStatus = topThreat.projectedStatus;
    etaWindow = formatEtaWindowWib(now, topThreat.etaMinMinutes, topThreat.etaMaxMinutes);
    originSector = topThreat.sample.sector;
    originDistKm = topThreat.sample.distanceKm;
    representativeWindKmh = Number(
      Math.max(center.windSpeedKmh, topThreat.sample.windSpeedKmh).toFixed(1)
    );
    representativeWindDeg = topThreat.sample.windDirectionDeg;
    representativeGustKmh = Number(
      Math.max(center.windGustsKmh, topThreat.sample.windGustsKmh).toFixed(1)
    );
  } else if (centerStatus !== 'none') {
    // Hujan sudah terjadi di titik pusat
    etaWindow = formatEtaWindowWib(now, 0, 45);
    originSector = 'CENTER';
    originDistKm = 0;
  }

  const summaryText = buildDeterministicSummaryText({
    locationLabel,
    finalStatus,
    centerStatus,
    etaWindow,
    originSector,
    originDistKm,
    windKmh: representativeWindKmh,
    gustKmh: representativeGustKmh,
    tempC: center.tempC,
    humidityPct: center.humidityPct,
    centerRainMm: center.precipitationMm,
    maxSectorRainMm,
    cloudTrend,
    bmkgWarning,
  });

  return {
    status: finalStatus,
    etaWindow,
    windKmh: representativeWindKmh,
    windDeg: representativeWindDeg,
    gustKmh: representativeGustKmh,
    tempC: center.tempC,
    humidityPct: center.humidityPct,
    centerRainMm: center.precipitationMm,
    maxSectorRainMm,
    originSector,
    originDistKm,
    cloudTrend,
    bmkgWarning,
    summaryText,
    samples,
  };
}

function buildDeterministicSummaryText(input: {
  locationLabel: string;
  finalStatus: WeatherStatus;
  centerStatus: WeatherStatus;
  etaWindow: string | null;
  originSector: OriginSector | null;
  originDistKm: 0 | 15 | 30;
  windKmh: number;
  gustKmh: number;
  tempC: number;
  humidityPct: number;
  centerRainMm: number;
  maxSectorRainMm: number;
  cloudTrend: CloudTrend;
  bmkgWarning: string | null;
}): string {
  const trendPhrase =
    input.cloudTrend === 'growing'
      ? 'Sel awan terpantau tumbuh/menguat dibanding 1 jam lalu.'
      : input.cloudTrend === 'decaying'
        ? 'Intensitas awan cenderung meluruh dibanding 1 jam lalu.'
        : 'Pola awan relatif stabil.';

  const bmkgNote = input.bmkgWarning ? ` Info BMKG: ${input.bmkgWarning}` : '';

  if (input.finalStatus === 'none') {
    const distantNote =
      input.maxSectorRainMm >= 0.4
        ? ` Terdeteksi hujan lokal (${input.maxSectorRainMm} mm) di radius pantau, namun arah angin (${input.windKmh} km/jam) tidak mengarah ke ${input.locationLabel}.`
        : ' Tidak ada sel hujan signifikan dalam radius 30 km.';
    return `Kondisi ${input.locationLabel} aman (${input.tempC}°C, kelembapan ${input.humidityPct}%).${distantNote} ${trendPhrase}${bmkgNote}`;
  }

  const statusLabel = STATUS_LABELS_ID[input.finalStatus];

  if (input.originSector === 'CENTER' || input.originDistKm === 0) {
    return `${statusLabel} (${input.centerRainMm} mm/jam) sedang berlangsung di ${input.locationLabel} (${input.etaWindow ?? 'sekarang'}). Angin ${input.windKmh} km/jam (gust ${input.gustKmh} km/jam). ${trendPhrase}${bmkgNote}`;
  }

  const sectorName = input.originSector ? SECTOR_LABELS_ID[input.originSector] : 'sekitar';
  const centerNote =
    input.centerStatus !== 'none'
      ? ` Saat ini titik lokasi sudah mengalami ${STATUS_LABELS_ID[input.centerStatus].toLowerCase()}.`
      : '';

  return `Peringatan ${statusLabel} bergerak dari sektor ${sectorName} (jarak ${input.originDistKm} km) menuju ${input.locationLabel} dengan angin ${input.windKmh} km/jam. Estimasi tiba ${input.etaWindow ?? '-'}.${centerNote} ${trendPhrase}${bmkgNote}`;
}
