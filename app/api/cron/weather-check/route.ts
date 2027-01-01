import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase';
import { executeLockedWeatherCycle } from '@/lib/weather-cycle';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function isValidBearerToken(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expectedSecret);
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/**
 * Endpoint Cron 1 Jam untuk dipanggil oleh cron-job.org.
 * - WAJIB dilindungi header `Authorization: Bearer ${process.env.CRON_SECRET}`
 * - WAJIB selalu memakai `locked_lat` dan `locked_lon` dari database
 * - Pada jam 00:00 WIB menjalankan agregasi `daily_summary` & RPC `cleanup_old_hourly_snapshots()`
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.includes('replace-with-strong-random-secret')) {
    return NextResponse.json(
      { error: 'CRON_SECRET belum dikonfigurasi di server.' },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get('authorization');
  if (!isValidBearerToken(authHeader, cronSecret)) {
    return NextResponse.json(
      { error: 'Unauthorized: Bearer token tidak valid.' },
      { status: 401 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase belum dikonfigurasi.' },
      { status: 503 }
    );
  }

  try {
    const outcome = await executeLockedWeatherCycle({
      runMidnightMaintenance: true,
      sendPushNotification: true,
      enableAiAdvice: false, // WAJIB false di jalur inti cron
      source: 'cron',
    });

    return NextResponse.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      ...outcome,
      aiCalled: false,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown cron error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
