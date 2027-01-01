import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase';
import { executeLockedWeatherCycle } from '@/lib/weather-cycle';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Memicu pemeriksaan radar secara manual dari tombol UI ("Perbarui Radar")
 * TETAP menggunakan koordinat terkunci (`locked_lat` & `locked_lon`).
 */
export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase belum dikonfigurasi.' },
      { status: 503 }
    );
  }

  try {
    const outcome = await executeLockedWeatherCycle({
      runMidnightMaintenance: false,
      sendPushNotification: false,
      source: 'manual_check_now',
    });

    if (outcome.skipped) {
      return NextResponse.json(
        { ok: false, error: outcome.reason ?? 'Lokasi belum dikunci.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      snapshot: outcome.snapshot,
      aiCalled: outcome.aiCalled,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal memperbarui radar.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
