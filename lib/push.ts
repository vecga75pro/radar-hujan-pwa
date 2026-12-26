import webpush from 'web-push';
import { getSupabaseAdmin } from './supabase';
import { isWithinQuietHours } from './time-wib';
import { RadarAnalysisResult, UserSettings, WeatherStatus } from './types';
import { STATUS_LABELS_ID, STATUS_SEVERITY } from './weather-engine';

export function isWebPushConfigured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subj = process.env.VAPID_SUBJECT;
  return Boolean(
    pub &&
      priv &&
      subj &&
      !pub.includes('your-vapid-public-key') &&
      !priv.includes('your-vapid-private-key')
  );
}

/**
 * Mengevaluasi apakah notifikasi Web Push boleh dikirim berdasarkan:
 * 1. Ambang batas minimum (`min_notify_status`)
 * 2. Jam senyap (`quiet_start_hour` s.d. `quiet_end_hour` WIB -> hanya `heavy_rain` ke atas)
 * 3. Cooldown anti-spam (`notify_cooldown_minutes` dari `last_notified_at`, kecuali eskalasi ke `storm`)
 */
export function evaluatePushEligibility(params: {
  status: WeatherStatus;
  wibHour: number;
  settings: Pick<
    UserSettings,
    | 'min_notify_status'
    | 'quiet_start_hour'
    | 'quiet_end_hour'
    | 'notify_cooldown_minutes'
    | 'last_notified_at'
    | 'last_notified_status'
  >;
  now?: Date;
}): { allowed: boolean; reason: string } {
  const { status, wibHour, settings, now = new Date() } = params;

  if (status === 'none') {
    return { allowed: false, reason: 'status_none' };
  }

  const currentSeverity = STATUS_SEVERITY[status];
  const minSeverity = STATUS_SEVERITY[settings.min_notify_status ?? 'light_rain'];

  if (currentSeverity < minSeverity) {
    return { allowed: false, reason: 'below_threshold' };
  }

  const inQuietHours = isWithinQuietHours(
    wibHour,
    settings.quiet_start_hour,
    settings.quiet_end_hour
  );

  if (inQuietHours && currentSeverity < STATUS_SEVERITY.heavy_rain) {
    return { allowed: false, reason: 'quiet_hours_filtered' };
  }

  if (settings.last_notified_at) {
    const elapsedMs = now.getTime() - new Date(settings.last_notified_at).getTime();
    const cooldownMs = Math.max(0, settings.notify_cooldown_minutes ?? 90) * 60_000;
    const escalatedToStorm =
      status === 'storm' && settings.last_notified_status !== 'storm';

    if (elapsedMs < cooldownMs && !escalatedToStorm) {
      return { allowed: false, reason: 'cooldown_active' };
    }
  }

  return { allowed: true, reason: 'eligible' };
}

export async function dispatchWeatherWebPush(params: {
  analysis: RadarAnalysisResult;
  aiAdvice: string | null;
  locationLabel: string;
}): Promise<{ sentCount: number; failedCount: number }> {
  if (!isWebPushConfigured()) {
    return { sentCount: 0, failedCount: 0 };
  }

  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );

  const supabase = getSupabaseAdmin();
  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('active', true);

  if (error || !subs || subs.length === 0) {
    return { sentCount: 0, failedCount: 0 };
  }

  const { analysis, aiAdvice, locationLabel } = params;
  const title = `Radar Hujan: ${STATUS_LABELS_ID[analysis.status]} (${locationLabel})`;
  const etaPart = analysis.etaWindow ? `ETA ${analysis.etaWindow}. ` : '';
  const body = aiAdvice
    ? `${etaPart}${aiAdvice}`
    : `${etaPart}${analysis.summaryText}`;

  const payload = JSON.stringify({
    title,
    body: body.length > 220 ? `${body.slice(0, 217)}...` : body,
    status: analysis.status,
    etaWindow: analysis.etaWindow,
    url: '/',
    timestamp: Date.now(),
  });

  let sentCount = 0;
  let failedCount = 0;
  const expiredIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payload,
          { TTL: 3600 }
        );
        sentCount += 1;
      } catch (err: unknown) {
        failedCount += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await supabase
      .from('push_subscriptions')
      .update({ active: false, updated_at: new Date().toISOString() })
      .in('id', expiredIds);
  }

  return { sentCount, failedCount };
}
