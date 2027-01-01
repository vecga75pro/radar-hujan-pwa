export type WeatherStatus =
  | 'none'
  | 'drizzle'
  | 'light_rain'
  | 'heavy_rain'
  | 'very_heavy_rain'
  | 'storm';

export type CompassSector =
  | 'N'
  | 'NE'
  | 'E'
  | 'SE'
  | 'S'
  | 'SW'
  | 'W'
  | 'NW';

export type OriginSector = CompassSector | 'CENTER';

export type CloudTrend = 'growing' | 'decaying' | 'stable';

export interface SamplePoint {
  id: string;
  sector: OriginSector;
  distanceKm: 0 | 15 | 30;
  bearingDeg: number; // Arah dari pusat ke titik sampel (0 = Utara, 90 = Timur, dst.)
  lat: number;
  lon: number;
}

export type RainIntensityBucket = 'none' | 'drizzle' | 'light' | 'heavy' | 'extreme';

export interface BmkgRawAlertMeta {
  title: string;
  description: string;
  pubDate: string | null;
  matchedAreas: string[];
  accepted: boolean;
  rejectReason: string | null;
}

export interface BmkgAuditMetadata {
  source: 'BMKG_NOWCAST_RSS';
  fetchedAt: string;
  scope: 'local_sidoarjo_surabaya_gresik' | 'regional_jatim' | 'regional_other' | 'outside_indonesia';
  provinceFilter: string | null;
  targetAreas: string[];
  matchedAreas: string[];
  totalFeedItems: number;
  acceptedCount: number;
  rejectedCount: number;
  hasLocalMatch: boolean;
  displayMessage: string;
  regionalNote: string | null;
  alerts: BmkgRawAlertMeta[];
  fetchError: string | null;
}

export interface SnapDropAuditMetadata {
  detected: boolean;
  previousCheckedAt: string | null;
  previousRainMm: number | null;
  previousStatus: WeatherStatus | null;
  currentRainMm: number;
  elapsedHours: number | null;
  note: string | null;
}

export type SnapshotSource = 'cron' | 'manual_check_now' | 'location_lock';

export interface PointWeatherObservation extends SamplePoint {
  tempC: number;
  humidityPct: number;
  precipitationMm: number;
  nextHourPrecipitationMm: number;
  weatherCode: number;
  windSpeedKmh: number;
  windDirectionDeg: number; // Arah datangnya angin (standar meteorologi: 0 = dari Utara menuju Selatan)
  windGustsKmh: number;
  // Single source of truth untuk UI radar & audit (opsional agar kompatibel dengan snapshot lama)
  effectiveRainMm?: number;
  rainBucket?: RainIntensityBucket;
  bmkgMeta?: BmkgAuditMetadata;
  snapDropMeta?: SnapDropAuditMetadata;
  snapshotSource?: SnapshotSource;
}

export interface RadarAnalysisResult {
  status: WeatherStatus;
  etaWindow: string | null; // Format: "xx.xx–xx.xx WIB" atau null jika 'none' / sedang berlangsung di pusat
  isCenterRaining: boolean;
  windKmh: number;
  windDeg: number;
  gustKmh: number;
  tempC: number;
  humidityPct: number;
  centerRainMm: number;
  maxSectorRainMm: number;
  originSector: OriginSector | null;
  originDistKm: 0 | 15 | 30;
  originRingKey: string | null; // Misal: "W_15" atau "CENTER_0"
  cloudTrend: CloudTrend;
  bmkgWarning: string | null;
  bmkgMeta: BmkgAuditMetadata | null;
  snapDropMeta: SnapDropAuditMetadata;
  summaryText: string;
  samples: PointWeatherObservation[];
}

export interface UserSettings {
  id: number;
  home_lat: number | null;
  home_lon: number | null;
  home_label: string;
  locked_lat: number | null;
  locked_lon: number | null;
  locked_label: string;
  locked_location_key: string;
  location_locked: boolean;
  location_updated_at: string | null;
  quiet_start_hour: number;
  quiet_end_hour: number;
  min_notify_status: Exclude<WeatherStatus, 'none'>;
  notify_cooldown_minutes: number;
  last_notified_at: string | null;
  last_notified_status: WeatherStatus | null;
  last_ai_called_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface HourlySnapshot {
  id: string;
  checked_at: string;
  wib_date: string;
  wib_hour: number;
  location_key: string;
  location_label: string;
  lat: number;
  lon: number;
  status: WeatherStatus;
  eta_window: string | null;
  wind_kmh: number;
  wind_deg: number;
  gust_kmh: number;
  temp_c: number | null;
  humidity_pct: number | null;
  center_rain_mm: number;
  max_sector_rain_mm: number;
  origin_sector: OriginSector | null;
  origin_dist_km: number;
  cloud_trend: CloudTrend;
  bmkg_warning: string | null;
  summary_text: string;
  ai_advice: string | null;
  sector_samples: PointWeatherObservation[];
  // Field turunan opsional untuk tampilan riwayat yang ringan (tidak mengubah skema SQL)
  snapshot_source?: SnapshotSource;
  same_hour_count?: number;
  same_hour_conflict?: boolean;
  manual_note?: string | null;
}

export interface DailySummary {
  id: string;
  summary_date: string;
  location_key: string;
  location_label: string;
  dominant_status: WeatherStatus;
  max_status: WeatherStatus;
  total_rain_mm: number;
  max_rain_mm: number;
  max_wind_kmh: number;
  avg_temp_c: number | null;
  avg_humidity_pct: number | null;
  rain_hours_count: number;
  peak_rain_hour_wib: number | null;
  dominant_origin_sector: OriginSector | null;
  snapshots_count: number;
  summary_note: string;
  created_at: string;
}

export interface LockLocationPayload {
  mode: 'setup_home' | 'home' | 'travel';
  lat?: number;
  lon?: number;
  label?: string;
}
