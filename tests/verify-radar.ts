import assert from 'node:assert/strict';
import { shouldCallAiAdvice } from '../lib/ai-advice';
import { buildTravelLocationKey, generateRadarSamplePoints } from '../lib/geo';
import { evaluatePushEligibility } from '../lib/push';
import { formatEtaWindowWib, isWithinQuietHours } from '../lib/time-wib';
import type { PointWeatherObservation } from '../lib/types';
import { analyzeRadarSnapshot } from '../lib/weather-engine';

// 1. Uji 17 titik sampel (1 pusat + 8x15km + 8x30km) & travel key
const points = generateRadarSamplePoints(-7.25747, 112.75209);
assert.equal(points.length, 17, 'Harus menghasilkan 17 titik sampel Open-Meteo batch');
assert.equal(points[0].sector, 'CENTER');
assert.equal(points.filter((p) => p.distanceKm === 15).length, 8);
assert.equal(points.filter((p) => p.distanceKm === 30).length, 8);

const travelKey = buildTravelLocationKey(-7.25747, 112.75209);
assert.equal(travelKey, 'travel_-7.26_112.75');
assert.notEqual(travelKey, 'home');

// 2. Uji proyeksi vektor angin: hujan lebat di Barat Daya (SW, 225 deg, 15 km) tertiup angin DARI 225 deg menuju pusat
const baseDate = new Date('2026-12-26T07:00:00.000Z'); // 14.00 WIB
const approachingSamples: PointWeatherObservation[] = points.map((p) => {
  const isSw15 = p.sector === 'SW' && p.distanceKm === 15;
  return {
    ...p,
    tempC: 29.5,
    humidityPct: 84,
    precipitationMm: isSw15 ? 9.2 : 0,
    nextHourPrecipitationMm: isSw15 ? 8.5 : 0,
    weatherCode: isSw15 ? 65 : 2,
    windSpeedKmh: 22,
    windDirectionDeg: 225, // Dari SW menuju NE (menuju pusat!)
    windGustsKmh: 34,
  };
});

const approachingResult = analyzeRadarSnapshot({
  samples: approachingSamples,
  previousSnapshot: {
    center_rain_mm: 0,
    max_sector_rain_mm: 1.0,
    humidity_pct: 76,
    sector_samples: [],
  },
  bmkgWarning: 'Waspada hujan lebat disertai angin kencang di Jawa Timur.',
  locationLabel: 'Rumah',
  now: baseDate,
});

assert.equal(approachingResult.status, 'heavy_rain');
assert.equal(approachingResult.originSector, 'SW');
assert.equal(approachingResult.originDistKm, 15);
assert.equal(approachingResult.cloudTrend, 'growing');
assert.ok(
  approachingResult.etaWindow && /^\d{2}\.\d{2}–\d{2}\.\d{2} WIB$/.test(approachingResult.etaWindow),
  `Format ETA harus xx.xx–xx.xx WIB, didapat: ${approachingResult.etaWindow}`
);

// 3. Uji proyeksi vektor angin menjauh: hujan di SW (225 deg), tapi angin bertiup DARI NE (45 deg) menjauhi pusat
const recedingSamples: PointWeatherObservation[] = approachingSamples.map((s) => ({
  ...s,
  windDirectionDeg: 45, // Menjauhi pusat!
}));

const recedingResult = analyzeRadarSnapshot({
  samples: recedingSamples,
  previousSnapshot: null,
  bmkgWarning: null,
  locationLabel: 'Rumah',
  now: baseDate,
});

assert.equal(recedingResult.status, 'none', 'Sel hujan yang bergerak menjauh tidak boleh memicu alarm palsu');
assert.equal(recedingResult.etaWindow, null);

// 4. Uji jam senyap & cooldown Web Push
assert.equal(isWithinQuietHours(23, 22, 6), true);
assert.equal(isWithinQuietHours(3, 22, 6), true);
assert.equal(isWithinQuietHours(7, 22, 6), false);

const quietLightRain = evaluatePushEligibility({
  status: 'light_rain',
  wibHour: 2,
  settings: {
    min_notify_status: 'light_rain',
    quiet_start_hour: 22,
    quiet_end_hour: 6,
    notify_cooldown_minutes: 90,
    last_notified_at: null,
    last_notified_status: null,
  },
  now: baseDate,
});
assert.equal(quietLightRain.allowed, false);
assert.equal(quietLightRain.reason, 'quiet_hours_filtered');

const quietHeavyRain = evaluatePushEligibility({
  status: 'heavy_rain',
  wibHour: 2,
  settings: {
    min_notify_status: 'light_rain',
    quiet_start_hour: 22,
    quiet_end_hour: 6,
    notify_cooldown_minutes: 90,
    last_notified_at: null,
    last_notified_status: null,
  },
  now: baseDate,
});
assert.equal(quietHeavyRain.allowed, true);

// 5. Uji gate AI Flash-Lite (>= heavy_rain & cooldown >= 2 jam)
process.env.GEMINI_API_KEY = 'test-dummy-key';
assert.equal(
  shouldCallAiAdvice({ status: 'light_rain', lastAiCalledAt: null, now: baseDate }),
  false
);
assert.equal(
  shouldCallAiAdvice({
    status: 'heavy_rain',
    lastAiCalledAt: new Date(baseDate.getTime() - 60 * 60 * 1000).toISOString(),
    now: baseDate,
  }),
  false
);
assert.equal(
  shouldCallAiAdvice({
    status: 'heavy_rain',
    lastAiCalledAt: new Date(baseDate.getTime() - 125 * 60 * 1000).toISOString(),
    now: baseDate,
  }),
  true
);

// 6. Uji format ETA WIB
const sampleEta = formatEtaWindowWib(baseDate, 20, 45);
assert.equal(sampleEta, '14.20–14.45 WIB');

console.log('ALL RADAR DETERMINISTIC TESTS PASSED!');
