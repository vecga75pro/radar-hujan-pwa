import {
  buildCompact30DayPatternLine,
  generatePracticalAiAdvice,
  shouldCallAiAdvice,
} from './ai-advice';
import { fetchBmkgEarlyWarningWithMeta } from './bmkg';
import { aggregateYesterdayAndCleanup } from './daily-aggregation';
import { isValidCoordinate } from './geo';
import { dispatchWeatherWebPush, evaluatePushEligibility } from './push';
import { getSupabaseAdmin } from './supabase';
import { getWibDateParts } from './time-wib';
import { DailySummary, HourlySnapshot, UserSettings } from './types';
import { analyzeRadarSnapshot, fetchOpenMeteoBatch } from './weather-engine';

export interface WeatherCycleOutcome {
  skipped: boolean;
  reason?: string;
  snapshot?: HourlySnapshot;
  aiCalled?: boolean;
  pushResult?: {
    eligible: boolean;
    reason: string;
    sentCount: number;
    failedCount: number;
  };
  midnightMaintenance?: {
    summaryDate: string;
    upsertedLocations: number;
    cleanedSnapshots: number;
  } | null;
}

export async function getOrCreateUserSettings(): Promise<UserSettings> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal membaca user_settings: ${error.message}`);
  }

  if (data) {
    return data as UserSettings;
  }

  const { data: inserted, error: insertError } = await supabase
    .from('user_settings')
    .insert({ id: 1 })
    .select('*')
    .single();

  if (insertError || !inserted) {
    throw new Error(`Gagal inisialisasi user_settings: ${insertError?.message ?? 'unknown'}`);
  }

  return inserted as UserSettings;
}

/**
 * Menjalankan satu siklus penuh pemeriksaan radar hujan 30 km:
 * 1. WAJIB selalu menggunakan `locked_lat` & `locked_lon` dari `user_settings`.
 * 2. Satu batch request Open-Meteo (17 titik) + peringatan dini BMKG + snapshot 1 jam sebelumnya.
 * 3. Analisis vektor angin deterministik (0 token AI).
 * 4. Opsional: Gemini Flash-Lite HANYA jika status >= heavy_rain dan cooldown >= 2 jam.
 * 5. Simpan ke `hourly_snapshots`.
 * 6. Pada jam 00:00 WIB: agregasi 24 jam sebelumnya ke `daily_summary` & RPC `cleanup_old_hourly_snapshots()`.
 * 7. Kirim Web Push Notification sesuai jam senyap & cooldown.
 */
export async function executeLockedWeatherCycle(options?: {
  runMidnightMaintenance?: boolean;
  sendPushNotification?: boolean;
  enableAiAdvice?: boolean;
  now?: Date;
}): Promise<WeatherCycleOutcome> {
  const now = options?.now ?? new Date();
  const runMidnight = options?.runMidnightMaintenance ?? true;
  const sendPush = options?.sendPushNotification ?? true;
  // Default false: jalur inti /api/cron/weather-check WAJIB deterministik 0 token AI (aiCalled = false)
  const enableAiAdvice = options?.enableAiAdvice ?? false;

  const supabase = getSupabaseAdmin();
  const settings = await getOrCreateUserSettings();

  // Aturan Kunci Lokasi Manual: WAJIB memakai locked_lat dan locked_lon
  if (
    !settings.location_locked ||
    !isValidCoordinate(settings.locked_lat, settings.locked_lon)
  ) {
    return {
      skipped: true,
      reason: 'Koordinat belum dikunci. Silakan lakukan setup lokasi rumah terlebih dahulu di PWA.',
    };
  }

  const lockedLat = settings.locked_lat!;
  const lockedLon = settings.locked_lon!;
  const locationKey = settings.locked_location_key || 'home';
  const locationLabel = settings.locked_label || 'Rumah';

  // Ambil data cuaca 17 titik, BMKG (dengan metadata mentah), dan 3 snapshot siklus sebelumnya secara paralel
  const [samples, bmkgResult, recentSnapsRes] = await Promise.all([
    fetchOpenMeteoBatch(lockedLat, lockedLon, now),
    fetchBmkgEarlyWarningWithMeta(lockedLat, lockedLon, locationKey, locationLabel),
    supabase
      .from('hourly_snapshots')
      .select('center_rain_mm, max_sector_rain_mm, humidity_pct, sector_samples, checked_at, status')
      .eq('location_key', locationKey)
      .order('checked_at', { ascending: false })
      .limit(3),
  ]);

  const recentSnapshots = (recentSnapsRes.data as HourlySnapshot[] | null) ?? [];
  const previousSnapshot = recentSnapshots[0] ?? null;

  const analysis = analyzeRadarSnapshot({
    samples,
    previousSnapshot,
    recentSnapshots,
    bmkgWarning: bmkgResult.warningText,
    bmkgMeta: bmkgResult.meta,
    locationLabel,
    now,
  });

  // Cek kelayakan AI Saran Praktis (dinonaktifkan di jalur inti cron -> aiCalled selalu false)
  let aiAdvice: string | null = null;
  let aiCalled = false;

  if (
    enableAiAdvice &&
    shouldCallAiAdvice({
      status: analysis.status,
      lastAiCalledAt: settings.last_ai_called_at,
      now,
    })
  ) {
    const { data: recentDaily } = await supabase
      .from('daily_summary')
      .select('rain_hours_count, max_rain_mm, peak_rain_hour_wib, dominant_origin_sector')
      .eq('location_key', locationKey)
      .order('summary_date', { ascending: false })
      .limit(30);

    const patternLine30d = buildCompact30DayPatternLine(
      (recentDaily ?? []) as DailySummary[],
      locationLabel
    );

    aiAdvice = await generatePracticalAiAdvice({
      analysis,
      locationLabel,
      patternLine30d,
    });

    if (aiAdvice) {
      aiCalled = true;
      await supabase
        .from('user_settings')
        .update({
          last_ai_called_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('id', 1);
    }
  }

  const { wibDate, wibHour } = getWibDateParts(now);

  // Simpan snapshot siklus saat ini ke hourly_snapshots
  const { data: insertedSnap, error: snapError } = await supabase
    .from('hourly_snapshots')
    .insert({
      checked_at: now.toISOString(),
      wib_date: wibDate,
      wib_hour: wibHour,
      location_key: locationKey,
      location_label: locationLabel,
      lat: lockedLat,
      lon: lockedLon,
      status: analysis.status,
      eta_window: analysis.etaWindow,
      wind_kmh: analysis.windKmh,
      wind_deg: analysis.windDeg,
      gust_kmh: analysis.gustKmh,
      temp_c: analysis.tempC,
      humidity_pct: analysis.humidityPct,
      center_rain_mm: analysis.centerRainMm,
      max_sector_rain_mm: analysis.maxSectorRainMm,
      origin_sector: analysis.originSector,
      origin_dist_km: analysis.originDistKm,
      cloud_trend: analysis.cloudTrend,
      bmkg_warning: analysis.bmkgWarning,
      summary_text: analysis.summaryText,
      ai_advice: aiAdvice,
      sector_samples: analysis.samples,
    })
    .select('*')
    .single();

  if (snapError || !insertedSnap) {
    throw new Error(`Gagal menyimpan hourly_snapshots: ${snapError?.message ?? 'unknown'}`);
  }

  // Tugas tengah malam jam 00:00 WIB (wibHour === 0): agregasi 24 jam sebelumnya & RPC cleanup
  let midnightMaintenance: WeatherCycleOutcome['midnightMaintenance'] = null;
  if (runMidnight && wibHour === 0) {
    midnightMaintenance = await aggregateYesterdayAndCleanup(now);
  }

  // Evaluasi & kirim Web Push Notification
  let pushResult: WeatherCycleOutcome['pushResult'] = {
    eligible: false,
    reason: 'push_disabled_for_call',
    sentCount: 0,
    failedCount: 0,
  };

  if (sendPush) {
    const eligibility = evaluatePushEligibility({
      status: analysis.status,
      wibHour,
      settings,
      now,
    });

    if (eligibility.allowed) {
      const dispatch = await dispatchWeatherWebPush({
        analysis,
        aiAdvice,
        locationLabel,
      });

      if (dispatch.sentCount > 0) {
        await supabase
          .from('user_settings')
          .update({
            last_notified_at: now.toISOString(),
            last_notified_status: analysis.status,
            updated_at: now.toISOString(),
          })
          .eq('id', 1);
      }

      pushResult = {
        eligible: true,
        reason: eligibility.reason,
        sentCount: dispatch.sentCount,
        failedCount: dispatch.failedCount,
      };
    } else {
      pushResult = {
        eligible: false,
        reason: eligibility.reason,
        sentCount: 0,
        failedCount: 0,
      };
    }
  }

  return {
    skipped: false,
    snapshot: insertedSnap as HourlySnapshot,
    aiCalled,
    pushResult,
    midnightMaintenance,
  };
}
