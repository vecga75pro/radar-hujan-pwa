import { CompassSector, OriginSector, SamplePoint } from './types';

const EARTH_RADIUS_KM = 6371;

export const COMPASS_DIRECTIONS: ReadonlyArray<{
  sector: CompassSector;
  bearingDeg: number;
  labelId: string;
}> = [
  { sector: 'N', bearingDeg: 0, labelId: 'Utara' },
  { sector: 'NE', bearingDeg: 45, labelId: 'Timur Laut' },
  { sector: 'E', bearingDeg: 90, labelId: 'Timur' },
  { sector: 'SE', bearingDeg: 135, labelId: 'Tenggara' },
  { sector: 'S', bearingDeg: 180, labelId: 'Selatan' },
  { sector: 'SW', bearingDeg: 225, labelId: 'Barat Daya' },
  { sector: 'W', bearingDeg: 270, labelId: 'Barat' },
  { sector: 'NW', bearingDeg: 315, labelId: 'Barat Laut' },
];

export const SECTOR_LABELS_ID: Record<OriginSector, string> = {
  CENTER: 'Titik Lokasi',
  N: 'Utara',
  NE: 'Timur Laut',
  E: 'Timur',
  SE: 'Tenggara',
  S: 'Selatan',
  SW: 'Barat Daya',
  W: 'Barat',
  NW: 'Barat Laut',
};

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Menghitung titik koordinat tujuan dari titik pusat dengan jarak (km) dan bearing derajat.
 */
export function destinationPoint(
  lat: number,
  lon: number,
  distanceKm: number,
  bearingDeg: number
): { lat: number; lon: number } {
  const angularDist = distanceKm / EARTH_RADIUS_KM;
  const brng = toRad(bearingDeg);
  const lat1 = toRad(lat);
  const lon1 = toRad(lon);

  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinAd = Math.sin(angularDist);
  const cosAd = Math.cos(angularDist);

  const lat2 = Math.asin(sinLat1 * cosAd + cosLat1 * sinAd * Math.cos(brng));
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * sinAd * cosLat1,
      cosAd - sinLat1 * Math.sin(lat2)
    );

  // Normalisasi bujur ke -180..180 dan bulatkan 5 desimal (~1.1 meter)
  const normLon = ((toDeg(lon2) + 540) % 360) - 180;

  return {
    lat: Number(toDeg(lat2).toFixed(5)),
    lon: Number(normLon.toFixed(5)),
  };
}

/**
 * Menghasilkan 17 titik sampel radar untuk 1 panggilan batch Open-Meteo:
 * - 1 titik pusat (locked_lat, locked_lon)
 * - 8 titik pada cincin radius 15 km di 8 arah mata angin
 * - 8 titik pada cincin radius 30 km di 8 arah mata angin
 */
export function generateRadarSamplePoints(
  centerLat: number,
  centerLon: number
): SamplePoint[] {
  const points: SamplePoint[] = [
    {
      id: 'CENTER_0',
      sector: 'CENTER',
      distanceKm: 0,
      bearingDeg: 0,
      lat: Number(centerLat.toFixed(5)),
      lon: Number(centerLon.toFixed(5)),
    },
  ];

  const radii: Array<15 | 30> = [15, 30];

  for (const distanceKm of radii) {
    for (const dir of COMPASS_DIRECTIONS) {
      const coord = destinationPoint(centerLat, centerLon, distanceKm, dir.bearingDeg);
      points.push({
        id: `${dir.sector}_${distanceKm}`,
        sector: dir.sector,
        distanceKm,
        bearingDeg: dir.bearingDeg,
        lat: coord.lat,
        lon: coord.lon,
      });
    }
  }

  return points;
}

/**
 * Membentuk location_key untuk mode bepergian sesuai aturan:
 * `travel_<lat_rounded>_<lon_rounded>` (dibulatkan 2 desimal ~1.1 km)
 * agar riwayat daily_summary rumah ('home') tidak pernah tercampur.
 */
export function buildTravelLocationKey(lat: number, lon: number): string {
  const latRounded = Number(lat).toFixed(2);
  const lonRounded = Number(lon).toFixed(2);
  return `travel_${latRounded}_${lonRounded}`;
}

/**
 * Selisih sudut terkecil antara dua arah derajat (0..180).
 */
export function smallestAngleDiffDeg(degA: number, degB: number): number {
  const diff = Math.abs(((degA - degB) % 360 + 360) % 360);
  return diff > 180 ? 360 - diff : diff;
}

export const SECTOR_BEARING_MAP: Record<OriginSector, number> = {
  CENTER: 0,
  N: 0,
  NE: 45,
  E: 90,
  SE: 135,
  S: 180,
  SW: 225,
  W: 270,
  NW: 315,
};

/**
 * Mengembalikan bearing kanonis searah jarum jam dari Utara (0°=N, 45°=NE, ..., 315°=NW).
 * Digunakan bersama oleh generator titik sampel dan komponen peta vektor agar tidak terbalik/terotasi.
 */
export function getCanonicalBearingDeg(sector: OriginSector): number {
  return SECTOR_BEARING_MAP[sector] ?? 0;
}

/**
 * Membentuk key ring/bucket kanonis, misalnya "W_15" atau "CENTER_0".
 */
export function formatSectorRingKey(sector: OriginSector, distanceKm: 0 | 15 | 30): string {
  return `${sector}_${distanceKm}`;
}

export function isValidCoordinate(lat: unknown, lon: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}
