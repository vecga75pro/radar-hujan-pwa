import { NextRequest, NextResponse } from 'next/server';
import { isWebPushConfigured } from '@/lib/push';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { WeatherStatus } from '@/lib/types';
import { getOrCreateUserSettings } from '@/lib/weather-cycle';

export const dynamic = 'force-dynamic';

/**
 * Mengambil seluruh data tampilan dashboard PWA secara READ-ONLY.
 * Membuka halaman sama sekali TIDAK menyentuh atau mengubah koordinat terkunci.
 */
export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      pushConfigured: isWebPushConfigured(),
      vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
      settings: null,
      latestSnapshot: null,
      dailySummaries: [],
      todaySnapshots: [],
    });
  }

  try {
    const supabase = getSupabaseAdmin();
    const settings = await getOrCreateUserSettings();
    const activeKey = settings.locked_location_key || 'home';
    const historyScope = request.nextUrl.searchParams.get('scope') || 'active';

    const [latestSnapRes, dailyRes, recentHourlyRes] = await Promise.all([
      supabase
        .from('hourly_snapshots')
        .select('*')
        .eq('location_key', activeKey)
        .order('checked_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      historyScope === 'all'
        ? supabase
            .from('daily_summary')
            .select('*')
            .order('summary_date', { ascending: false })
            .limit(45)
        : supabase
            .from('daily_summary')
            .select('*')
            .eq('location_key', activeKey)
            .order('summary_date', { ascending: false })
            .limit(30),
      supabase
        .from('hourly_snapshots')
        .select('*')
        .eq('location_key', activeKey)
        .order('checked_at', { ascending: false })
        .limit(24),
    ]);

    return NextResponse.json({
      configured: true,
      pushConfigured: isWebPushConfigured(),
      vapidPublicKey:
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
        !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY.includes('your-vapid-public-key')
          ? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
          : null,
      settings,
      latestSnapshot: latestSnapRes.data ?? null,
      dailySummaries: dailyRes.data ?? [],
      recentSnapshots: recentHourlyRes.data ?? [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal memuat dashboard';
    return NextResponse.json({ configured: true, error: message }, { status: 500 });
  }
}

const VALID_MIN_STATUSES: ReadonlyArray<Exclude<WeatherStatus, 'none'>> = [
  'drizzle',
  'light_rain',
  'heavy_rain',
  'very_heavy_rain',
  'storm',
];

/**
 * Memperbarui pengaturan jam senyap & ambang batas notifikasi Web Push.
 */
export async function PATCH(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase belum dikonfigurasi.' }, { status: 503 });
  }

  try {
    const body = (await request.json()) as {
      quiet_start_hour?: number;
      quiet_end_hour?: number;
      min_notify_status?: Exclude<WeatherStatus, 'none'>;
      notify_cooldown_minutes?: number;
    };

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (
      typeof body.quiet_start_hour === 'number' &&
      body.quiet_start_hour >= 0 &&
      body.quiet_start_hour <= 23
    ) {
      updates.quiet_start_hour = Math.floor(body.quiet_start_hour);
    }

    if (
      typeof body.quiet_end_hour === 'number' &&
      body.quiet_end_hour >= 0 &&
      body.quiet_end_hour <= 23
    ) {
      updates.quiet_end_hour = Math.floor(body.quiet_end_hour);
    }

    if (
      body.min_notify_status &&
      VALID_MIN_STATUSES.includes(body.min_notify_status)
    ) {
      updates.min_notify_status = body.min_notify_status;
    }

    if (
      typeof body.notify_cooldown_minutes === 'number' &&
      body.notify_cooldown_minutes >= 0 &&
      body.notify_cooldown_minutes <= 720
    ) {
      updates.notify_cooldown_minutes = Math.floor(body.notify_cooldown_minutes);
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('user_settings')
      .update(updates)
      .eq('id', 1)
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return NextResponse.json({ ok: true, settings: data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal memperbarui pengaturan';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
