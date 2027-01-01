import assert from 'node:assert/strict';
import { shouldCallAiAdvice } from '../lib/ai-advice';
import {
  filterBmkgAlertsForLocation,
  matchTargetAreas,
  NO_SPECIFIC_LOCAL_WARNING_TEXT,
} from '../lib/bmkg';
import {
  buildPreviousCronComparisonText,
  groupHourlySnapshotsByHour,
} from '../lib/snapshot-utils';
import {
  buildTravelLocationKey,
  generateRadarSamplePoints,
  getCanonicalBearingDeg,
} from '../lib/geo';
import { evaluatePushEligibility } from '../lib/push';
import { formatEtaWindowWib, isWithinQuietHours } from '../lib/time-wib';
import type { PointWeatherObservation } from '../lib/types';
import {
  analyzeRadarSnapshot,
  classifyRainBucket,
  classifyWeatherStatus,
  computeEffectiveRainMm,
  detectRainSnapDrop,
} from '../lib/weather-engine';

// 1. Uji 17 titik sampel (1 pusat + 8x15km + 8x30km) & bearing searah jarum jam dari Utara
const centerLat = -7.365; // Geluran, Sidoarjo
const centerLon = 112.71;
const points = generateRadarSamplePoints(centerLat, centerLon);
assert.equal(points.length, 17, 'Harus menghasilkan 17 titik sampel Open-Meteo batch');
assert.equal(points[0].sector, 'CENTER');
assert.equal(points.filter((p) => p.distanceKm === 15).length, 8);
assert.equal(points.filter((p) => p.distanceKm === 30).length, 8);

const n15 = points.find((p) => p.id === 'N_15')!;
const e15 = points.find((p) => p.id === 'E_15')!;
const s15 = points.find((p) => p.id === 'S_15')!;
const w15 = points.find((p) => p.id === 'W_15')!;
assert.equal(getCanonicalBearingDeg('N'), 0);
assert.equal(getCanonicalBearingDeg('NE'), 45);
assert.equal(getCanonicalBearingDeg('E'), 90);
assert.equal(getCanonicalBearingDeg('SE'), 135);
assert.equal(getCanonicalBearingDeg('S'), 180);
assert.equal(getCanonicalBearingDeg('SW'), 225);
assert.equal(getCanonicalBearingDeg('W'), 270);
assert.equal(getCanonicalBearingDeg('NW'), 315);
assert.ok(n15.lat > centerLat, 'N_15 harus berada di Utara (lat lebih besar)');
assert.ok(s15.lat < centerLat, 'S_15 harus berada di Selatan (lat lebih kecil)');
assert.ok(e15.lon > centerLon, 'E_15 harus berada di Timur (lon lebih besar)');
assert.ok(w15.lon < centerLon, 'W_15 harus berada di Barat (lon lebih kecil)');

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

// 7. Uji single source of truth & ETA saat titik pusat (CENTER_0) sudah hujan aktif
const centerRainingSamples: PointWeatherObservation[] = points.map((p) => {
  const isCenter = p.sector === 'CENTER';
  const isW15 = p.sector === 'W' && p.distanceKm === 15;
  return {
    ...p,
    tempC: 26,
    humidityPct: 92,
    precipitationMm: isCenter ? 2.1 : isW15 ? 8.0 : 0,
    nextHourPrecipitationMm: isW15 ? 7.0 : 0.5,
    weatherCode: isCenter ? 61 : isW15 ? 65 : 2,
    windSpeedKmh: 10,
    windDirectionDeg: 270,
    windGustsKmh: 20,
  };
});

const centerRainingResult = analyzeRadarSnapshot({
  samples: centerRainingSamples,
  previousSnapshot: null,
  bmkgWarning: null,
  locationLabel: 'Geluran Rumah',
  now: baseDate,
});
assert.equal(centerRainingResult.isCenterRaining, true);
assert.equal(centerRainingResult.etaWindow, null, 'Saat pusat sudah hujan, ETA kedatangan berjam-jam harus null');
assert.equal(centerRainingResult.originSector, 'CENTER');
assert.equal(centerRainingResult.originRingKey, 'CENTER_0');
const expectedMaxRing = Math.max(
  ...centerRainingResult.samples.slice(1).map((s) => computeEffectiveRainMm(s))
);
assert.equal(centerRainingResult.maxSectorRainMm, expectedMaxRing, 'maxSectorRainMm harus cocok dengan array sektor yang dirender');
assert.equal(centerRainingResult.samples.find((s) => s.id === 'W_15')?.rainBucket, classifyRainBucket(8.0));

// 8. Uji filter keras BMKG (tolak WITA/WIT, tolak luar Jawa Timur, cocokkan SIDOARJO/SURABAYA/GRESIK)
const bmkgFiltered = filterBmkgAlertsForLocation({
  lat: centerLat,
  lon: centerLon,
  locationKey: 'home',
  locationLabel: 'Geluran Rumah',
  items: [
    {
      title: 'Peringatan Dini Cuaca Bali',
      description: 'Hujan lebat di Denpasar pukul 14.00 WITA hingga 16.00 WITA.',
      pubDate: '2026-12-28T07:00:00Z',
    },
    {
      title: 'Peringatan Dini Cuaca Jawa Timur',
      description: 'Berpotensi hujan sedang-lebat di KAB. MALANG, KOTA BATU pukul 14.00 WIB s.d. 16.00 WIB.',
      pubDate: '2026-12-28T07:00:00Z',
    },
    {
      title: 'Peringatan Dini Cuaca Jawa Timur',
      description: 'Berpotensi hujan sedang-lebat di KAB. SIDOARJO: Taman, Waru, Sedati; KOTA SURABAYA: Wonokromo; KAB. LAMONGAN: Babat pukul 14.00 WIB s.d. 16.30 WIB.',
      pubDate: '2026-12-28T07:05:00Z',
    },
  ],
});
assert.equal(bmkgFiltered.meta.hasLocalMatch, true);
assert.equal(bmkgFiltered.meta.acceptedCount, 1);
assert.equal(bmkgFiltered.meta.rejectedCount, 2);
assert.ok(bmkgFiltered.meta.matchedAreas.includes('KAB. SIDOARJO'));
assert.ok(bmkgFiltered.meta.matchedAreas.includes('KOTA SURABAYA'));
assert.ok(bmkgFiltered.meta.matchedAreas.includes('TAMAN'));
assert.ok(bmkgFiltered.meta.matchedAreas.includes('WARU'));
assert.ok(bmkgFiltered.meta.matchedAreas.includes('SEDATI'));
assert.ok(bmkgFiltered.meta.matchedAreas.includes('WONOKROMO'));
assert.ok(bmkgFiltered.warningText?.includes('KAB. SIDOARJO'));
assert.ok(!bmkgFiltered.warningText?.includes('LAMONGAN'), 'Daftar kecamatan/kabupaten di luar 3 wilayah target tidak boleh ikut tampil');
assert.equal(bmkgFiltered.meta.alerts.length, 3, 'Metadata mentah seluruh item wajib tersimpan untuk audit');

// 8b. Uji batas kata whitelist kecamatan (TAMAN tidak cocok TAMANSARI, Gresik Selatan cocok DRIYOREJO/MENGANTI)
assert.deepEqual(
  matchTargetAreas('KAB. BANYUWANGI: Tamansari, Pertamanan'),
  [],
  'TAMAN tidak boleh salah cocok dengan TAMANSARI/PERTAMANAN'
);
const gresikSelatanAreas = matchTargetAreas(
  'Jawa Timur: Driyorejo, Menganti, Kedamean, Wringinanom, Cerme, Benjeng, Balongpanggang.'
);
assert.equal(gresikSelatanAreas.length, 7, 'Seluruh 7 kecamatan Gresik Selatan harus cocok');

const surabayaKecMatch = matchTargetAreas('Dukuh Pakis, Tenggilis Mejoyo, Lakarsantri.');
assert.deepEqual(surabayaKecMatch, ['DUKUH PAKIS', 'LAKARSANTRI', 'TENGGILIS MEJOYO']);

// 8c. Uji pengelompokan jam tanpa membuang manual_check_now (terbaru -> terlama)
const baseSnap = {
  location_key: 'home',
  location_label: 'Rumah',
  lat: -7.365,
  lon: 112.71,
  eta_window: null,
  wind_kmh: 10,
  wind_deg: 270,
  gust_kmh: 18,
  temp_c: 27,
  humidity_pct: 86,
  max_sector_rain_mm: 0,
  origin_sector: null,
  origin_dist_km: 0,
  cloud_trend: 'stable' as const,
  bmkg_warning: null,
  summary_text: 'Test',
  ai_advice: null,
};

const grouped = groupHourlySnapshotsByHour([
  {
    ...baseSnap,
    id: 'cron-14',
    checked_at: '2027-01-01T07:00:00.000Z',
    wib_date: '2027-01-01',
    wib_hour: 14,
    status: 'light_rain',
    center_rain_mm: 2.78,
    sector_samples: [],
    snapshot_source: 'cron',
  },
  {
    ...baseSnap,
    id: 'cron-15',
    checked_at: '2027-01-01T08:00:00.000Z',
    wib_date: '2027-01-01',
    wib_hour: 15,
    status: 'drizzle',
    center_rain_mm: 0.43,
    sector_samples: [],
    snapshot_source: 'cron',
  },
  {
    ...baseSnap,
    id: 'manual-15-28',
    checked_at: '2027-01-01T08:28:00.000Z',
    wib_date: '2027-01-01',
    wib_hour: 15,
    status: 'drizzle',
    center_rain_mm: 0.35,
    sector_samples: [],
    snapshot_source: 'manual_check_now',
  },
  {
    ...baseSnap,
    id: 'manual-15-47',
    checked_at: '2027-01-01T08:47:00.000Z',
    wib_date: '2027-01-01',
    wib_hour: 15,
    status: 'none',
    center_rain_mm: 0.05,
    sector_samples: [],
    snapshot_source: 'manual_check_now',
  },
]);

assert.equal(grouped.length, 2, 'Harus terbentuk 2 grup jam (15.00 dan 14.00)');
assert.equal(grouped[0].wib_hour, 15, 'Grup terbaru (15.00 WIB) harus di atas');
assert.equal(grouped[1].wib_hour, 14);
assert.equal(grouped[0].items.length, 3, 'Seluruh snapshot di jam 15.00 wajib dipertahankan');
assert.deepEqual(
  grouped[0].items.map((i) => i.id),
  ['manual-15-47', 'manual-15-28', 'cron-15'],
  'Item di dalam grup harus urut checked_at terbaru -> terlama'
);
assert.ok(grouped[0].summaryLine.includes('3 catatan'));
assert.ok(grouped[0].summaryLine.includes('turun dari 2.78 mm (14.00 WIB)'));

// Skenario 1: latest adalah cron (15.00 WIB) -> bandingkan dengan cron sebelumnya (14.00 WIB)
const cronComparison = buildPreviousCronComparisonText([
  { ...grouped[0].items[2] }, // cron 15.00 WIB, 0.43 mm
  { ...grouped[1].items[0] }, // cron 14.00 WIB, 2.78 mm
]);
assert.equal(
  cronComparison,
  'Turun dari 2.78 mm (Cron 14.00 WIB) ke 0.43 mm (Cron 15.00 WIB), tren meluruh.'
);

// Skenario 2: latest adalah manual_check_now (15.47 WIB) -> bandingkan dengan cron terakhir yang lebih awal (15.00 WIB)
const manualComparison = buildPreviousCronComparisonText([
  { ...grouped[0].items[0] }, // manual 15.47 WIB, 0.05 mm
  { ...grouped[0].items[1] }, // manual 15.28 WIB, 0.35 mm
  { ...grouped[0].items[2] }, // cron 15.00 WIB, 0.43 mm
  { ...grouped[1].items[0] }, // cron 14.00 WIB, 2.78 mm
]);
assert.equal(
  manualComparison,
  'Turun dari 0.43 mm (Cron 15.00 WIB) ke 0.05 mm (Manual 15.47 WIB), tren meluruh.'
);
assert.ok(
  !manualComparison?.includes('15.00 WIB ke 15.00 WIB'),
  'Tidak boleh menampilkan jam yang sama jika waktu aktual/sumbernya berbeda'
);

const bmkgEmpty = filterBmkgAlertsForLocation({
  lat: centerLat,
  lon: centerLon,
  locationKey: 'home',
  locationLabel: 'Geluran Rumah',
  items: [
    {
      title: 'Peringatan Dini Cuaca Sulawesi Selatan',
      description: 'Hujan lebat pukul 15.00 WITA.',
      pubDate: null,
    },
  ],
});
assert.equal(bmkgEmpty.meta.hasLocalMatch, false);
assert.equal(bmkgEmpty.meta.displayMessage, NO_SPECIFIC_LOCAL_WARNING_TEXT);
assert.equal(bmkgEmpty.warningText, null);

// 9. Uji guardrail snap-drop (hujan lebat -> 0.03 mm/jam dalam 1 jam)
const snapDrop = detectRainSnapDrop({
  currentCenterRainMm: 0.03,
  recentSnapshots: [
    {
      checked_at: new Date(baseDate.getTime() - 60 * 60 * 1000).toISOString(),
      center_rain_mm: 8.4,
      status: 'heavy_rain',
    },
  ],
  now: baseDate,
});
assert.equal(snapDrop.detected, true);
assert.ok(snapDrop.note?.includes('0.03 mm/jam'));

// 10. Uji ambang keras gerimis (drizzle): weatherCode 51 tidak boleh mem-bypass effectiveRainMm < 0.15
assert.equal(
  classifyWeatherStatus(0.03, 51, 12),
  'none',
  'weatherCode 51 dengan 0.03 mm/jam harus menjadi none (trace/virga)'
);
assert.equal(
  classifyWeatherStatus(0.14, 51, 12),
  'none',
  'weatherCode 51 dengan 0.14 mm/jam masih di bawah ambang 0.15 mm/jam'
);
assert.equal(
  classifyWeatherStatus(0.15, 51, 12),
  'drizzle',
  'weatherCode 51 dengan 0.15 mm/jam baru boleh menjadi drizzle'
);
assert.equal(
  classifyWeatherStatus(0.03, 53, 10),
  'none',
  'weatherCode 53 dengan 0.03 mm/jam harus tetap none'
);

const traceDrizzleSamples: PointWeatherObservation[] = points.map((p) => {
  const isCenter = p.sector === 'CENTER';
  return {
    ...p,
    tempC: 27,
    humidityPct: 85,
    precipitationMm: isCenter ? 0.03 : 0,
    nextHourPrecipitationMm: 0,
    weatherCode: isCenter ? 51 : 2,
    windSpeedKmh: 8,
    windDirectionDeg: 270,
    windGustsKmh: 12,
  };
});

const traceDrizzleResult = analyzeRadarSnapshot({
  samples: traceDrizzleSamples,
  previousSnapshot: null,
  bmkgWarning: null,
  locationLabel: 'Geluran Rumah',
  now: baseDate,
});
assert.equal(traceDrizzleResult.status, 'none');
assert.equal(traceDrizzleResult.isCenterRaining, false);
assert.notEqual(traceDrizzleResult.originSector, 'CENTER', '0.03 mm/jam tidak boleh mengunci origin_sector ke CENTER_0');
assert.equal(traceDrizzleResult.centerRainMm, 0.03, 'Nilai mentah 0.03 mm/jam harus tetap tersimpan untuk audit');
assert.equal(traceDrizzleResult.samples[0].weatherCode, 51, 'weatherCode mentah harus tetap tersimpan');
assert.equal(traceDrizzleResult.samples[0].rainBucket, 'none');

const realDrizzleSamples: PointWeatherObservation[] = traceDrizzleSamples.map((s) =>
  s.sector === 'CENTER' ? { ...s, precipitationMm: 0.15 } : s
);
const realDrizzleResult = analyzeRadarSnapshot({
  samples: realDrizzleSamples,
  previousSnapshot: null,
  bmkgWarning: null,
  locationLabel: 'Geluran Rumah',
  now: baseDate,
});
assert.equal(realDrizzleResult.status, 'drizzle');
assert.equal(realDrizzleResult.isCenterRaining, true);
assert.equal(realDrizzleResult.originSector, 'CENTER');
assert.equal(realDrizzleResult.originRingKey, 'CENTER_0');
assert.equal(realDrizzleResult.samples[0].rainBucket, 'drizzle');

console.log('ALL RADAR DETERMINISTIC TESTS PASSED!');
