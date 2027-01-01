import { NextRequest, NextResponse } from 'next/server';
import { buildTravelLocationKey, isValidCoordinate } from '@/lib/geo';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { LockLocationPayload, UserSettings } from '@/lib/types';
import {
  executeLockedWeatherCycle,
  getOrCreateUserSettings,
} from '@/lib/weather-cycle';

export const dynamic = 'force-dynamic';

/**
 * Endpoint Kunci Lokasi Manual (`POST /api/location/lock`).
 * HANYA dipanggil saat pengguna menekan:
 * 1. Simpan Lokasi Rumah (setup awal -> `mode: 'setup_home'`)
 * 2. Request Lokasi Baru (`mode: 'travel'` -> `locked_location_key = travel_<lat_rounded>_<lon_rounded>`)
 * 3. Kunci ke Rumah (`mode: 'home'` -> `locked_location_key = 'home'`)
 *
 * Koordinat aktif TIDAK PERNAH ditimpa otomatis saat halaman/PWA dibuka.
 */
export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Konfigurasi Supabase belum diisi pada environment variables.' },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as LockLocationPayload & {
      skipImmediateCheck?: boolean;
    };
    const { mode } = body;

    if (mode !== 'setup_home' && mode !== 'home' && mode !== 'travel') {
      return NextResponse.json(
        { error: "Mode kunci lokasi tidak valid. Gunakan 'setup_home', 'home', atau 'travel'." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const currentSettings = await getOrCreateUserSettings();
    const nowIso = new Date().toISOString();

    let updateData: Partial<UserSettings> & { updated_at: string };

    if (mode === 'setup_home') {
      if (!isValidCoordinate(body.lat, body.lon)) {
        return NextResponse.json(
          { error: 'Koordinat rumah (lat/lon) tidak valid.' },
          { status: 400 }
        );
      }

      const lat = Number(body.lat!.toFixed(5));
      const lon = Number(body.lon!.toFixed(5));
      const label = body.label?.trim() || 'Rumah';

      updateData = {
        home_lat: lat,
        home_lon: lon,
        home_label: label,
        locked_lat: lat,
        locked_lon: lon,
        locked_label: label,
        locked_location_key: 'home',
        location_locked: true,
        location_updated_at: nowIso,
        updated_at: nowIso,
      };
    } else if (mode === 'home') {
      if (!isValidCoordinate(currentSettings.home_lat, currentSettings.home_lon)) {
        return NextResponse.json(
          { error: 'Koordinat rumah belum diatur. Silakan lakukan setup rumah terlebih dahulu.' },
          { status: 400 }
        );
      }

      const label = currentSettings.home_label || 'Rumah';
      updateData = {
        locked_lat: currentSettings.home_lat,
        locked_lon: currentSettings.home_lon,
        locked_label: label,
        locked_location_key: 'home',
        location_locked: true,
        location_updated_at: nowIso,
        updated_at: nowIso,
      };
    } else {
      // mode === 'travel' (Request Lokasi Baru)
      if (!isValidCoordinate(body.lat, body.lon)) {
        return NextResponse.json(
          { error: 'Koordinat GPS baru (lat/lon) tidak valid.' },
          { status: 400 }
        );
      }

      const lat = Number(body.lat!.toFixed(5));
      const lon = Number(body.lon!.toFixed(5));
      const travelKey = buildTravelLocationKey(lat, lon);
      const label =
        body.label?.trim() || `Lokasi Baru (${lat.toFixed(2)}, ${lon.toFixed(2)})`;

      updateData = {
        locked_lat: lat,
        locked_lon: lon,
        locked_label: label,
        locked_location_key: travelKey,
        location_locked: true,
        location_updated_at: nowIso,
        updated_at: nowIso,
      };
    }

    const { data: updatedSettings, error: updateErr } = await supabase
      .from('user_settings')
      .update(updateData)
      .eq('id', 1)
      .select('*')
      .single();

    if (updateErr || !updatedSettings) {
      throw new Error(`Gagal menyimpan kunci lokasi: ${updateErr?.message ?? 'unknown'}`);
    }

    let snapshot = null;
    let checkWarning: string | null = null;

    if (!body.skipImmediateCheck) {
      try {
        const cycle = await executeLockedWeatherCycle({
          runMidnightMaintenance: false,
          sendPushNotification: false,
          source: 'location_lock',
        });
        snapshot = cycle.snapshot ?? null;
      } catch (checkErr: unknown) {
        checkWarning =
          checkErr instanceof Error
            ? checkErr.message
            : 'Lokasi berhasil dikunci, namun pengambilan cuaca awal tertunda.';
      }
    }

    return NextResponse.json({
      ok: true,
      settings: updatedSettings,
      snapshot,
      warning: checkWarning,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal mengunci lokasi.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
