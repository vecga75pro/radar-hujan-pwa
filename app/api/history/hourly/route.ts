import { NextRequest, NextResponse } from 'next/server';
import { extractSnapshotSource, groupHourlySnapshotsByHour } from '@/lib/snapshot-utils';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { HourlySnapshot } from '@/lib/types';
import { STATUS_LABELS_ID } from '@/lib/weather-engine';

export const dynamic = 'force-dynamic';

/**
 * Mengambil SELURUH `hourly_snapshots` (cron, manual_check_now, location_lock)
 * pada tanggal (`wib_date`) dan `location_key` tertentu tanpa membuang data manual.
 * Grup jam diurutkan terbaru -> terlama, item di dalam grup diurutkan checked_at terbaru -> terlama.
 */
export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ snapshots: [], groups: [] });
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
        'id, checked_at, wib_date, wib_hour, location_key, location_label, status, eta_window, wind_kmh, gust_kmh, temp_c, humidity_pct, center_rain_mm, max_sector_rain_mm, origin_sector, origin_dist_km, cloud_trend, bmkg_warning, summary_text, ai_advice, sector_samples'
      )
      .eq('wib_date', date)
      .eq('location_key', locationKey)
      .order('checked_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    const rawRows = (data ?? []) as HourlySnapshot[];
    const lightweight = rawRows.map(({ sector_samples, ...rest }) => ({
      ...rest,
      sector_samples: [],
      snapshot_source: extractSnapshotSource({
        sector_samples,
        snapshot_source: rest.snapshot_source,
      }),
    }));

    const groups = groupHourlySnapshotsByHour(lightweight, STATUS_LABELS_ID);

    return NextResponse.json({ snapshots: lightweight, groups });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal memuat detail per jam';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
