import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/**
 * Mengambil rincian `hourly_snapshots` pada tanggal (`wib_date`) dan `location_key` tertentu
 * saat pengguna meng-expand kartu pada tab Riwayat Harian.
 */
export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ snapshots: [] });
  }

  const date = request.nextUrl.searchParams.get('date');
  const locationKey = request.nextUrl.searchParams.get('location_key');

  if (!date || !locationKey) {
    return NextResponse.json(
      { error: 'Parameter date dan location_key wajib diisi.' },
      { status: 400 }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('hourly_snapshots')
      .select(
        'id, checked_at, wib_date, wib_hour, location_key, location_label, status, eta_window, wind_kmh, gust_kmh, temp_c, humidity_pct, center_rain_mm, max_sector_rain_mm, origin_sector, origin_dist_km, cloud_trend, bmkg_warning, summary_text, ai_advice'
      )
      .eq('wib_date', date)
      .eq('location_key', locationKey)
      .order('wib_hour', { ascending: true });

    if (error) {
      throw new Error(error.message);
    }

    return NextResponse.json({ snapshots: data ?? [] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal memuat detail per jam';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
