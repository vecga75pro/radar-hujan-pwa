'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Compass,
  Droplets,
  History,
  Home,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  Radar,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Thermometer,
  TrendingDown,
  TrendingUp,
  Wind,
} from 'lucide-react';
import { formatSectorRingKey, SECTOR_LABELS_ID } from '@/lib/geo';
import {
  DailySummary,
  HourlySnapshot,
  UserSettings,
  WeatherStatus,
} from '@/lib/types';
import { STATUS_LABELS_ID } from '@/lib/weather-engine';
import DailyHistoryTab from './DailyHistoryTab';
import RadarCompass from './RadarCompass';
import WeatherIcon from './WeatherIcon';

interface DashboardApiResponse {
  configured: boolean;
  pushConfigured: boolean;
  vapidPublicKey: string | null;
  settings: UserSettings | null;
  latestSnapshot: HourlySnapshot | null;
  dailySummaries: DailySummary[];
  recentSnapshots: HourlySnapshot[];
  error?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const STATUS_CARD_STYLE: Record<WeatherStatus, string> = {
  none: 'border-emerald-500/30 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900',
  drizzle: 'border-cyan-500/35 bg-gradient-to-br from-cyan-950/45 via-slate-900 to-slate-900',
  light_rain: 'border-sky-500/40 bg-gradient-to-br from-sky-950/50 via-slate-900 to-slate-900',
  heavy_rain: 'border-amber-500/45 bg-gradient-to-br from-amber-950/50 via-slate-900 to-slate-900',
  very_heavy_rain:
    'border-orange-500/50 bg-gradient-to-br from-orange-950/55 via-slate-900 to-slate-900',
  storm: 'border-rose-500/55 bg-gradient-to-br from-rose-950/60 via-slate-900 to-slate-900',
};

export function DashboardClient() {
  const [data, setData] = useState<DashboardApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<'radar' | 'history'>('radar');
  const [historyScope, setHistoryScope] = useState<'active' | 'all'>('active');

  // Form Setup Lokasi Rumah (HANYA dipicu manual oleh pengguna)
  const [showHomeSetup, setShowHomeSetup] = useState<boolean>(false);
  const [homeLatInput, setHomeLatInput] = useState<string>('');
  const [homeLonInput, setHomeLonInput] = useState<string>('');
  const [homeLabelInput, setHomeLabelInput] = useState<string>('Rumah');

  // Form Request Lokasi Baru (Travel)
  const [showTravelModal, setShowTravelModal] = useState<boolean>(false);
  const [travelLabelInput, setTravelLabelInput] = useState<string>('Lokasi Perjalanan');

  // Web Push & Pengaturan Jam Senyap
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [showNotifySettings, setShowNotifySettings] = useState<boolean>(false);
  const [quietStart, setQuietStart] = useState<number>(22);
  const [quietEnd, setQuietEnd] = useState<number>(6);
  const [minNotifyStatus, setMinNotifyStatus] =
    useState<Exclude<WeatherStatus, 'none'>>('light_rain');

  const fetchDashboard = useCallback(
    async (scope: 'active' | 'all' = historyScope) => {
      try {
        const res = await fetch(`/api/dashboard?scope=${scope}`, {
          cache: 'no-store',
        });
        const json = (await res.json()) as DashboardApiResponse;
        setData(json);

        if (json.settings) {
          setQuietStart(json.settings.quiet_start_hour ?? 22);
          setQuietEnd(json.settings.quiet_end_hour ?? 6);
          setMinNotifyStatus(json.settings.min_notify_status ?? 'light_rain');
          if (json.settings.home_lat !== null && json.settings.home_lon !== null) {
            setHomeLatInput(String(json.settings.home_lat));
            setHomeLonInput(String(json.settings.home_lon));
            setHomeLabelInput(json.settings.home_label || 'Rumah');
          }
          if (!json.settings.location_locked) {
            setShowHomeSetup(true);
          }
        }
      } catch {
        setFeedback({
          type: 'error',
          text: 'Gagal memuat data dashboard dari server.',
        });
      } finally {
        setLoading(false);
      }
    },
    [historyScope]
  );

  /**
   * Saat halaman/PWA dibuka:
   * - HANYA memuat data read-only dari `/api/dashboard` dan mendaftarkan Service Worker.
   * - TIDAK PERNAH meminta GPS otomatis atau menimpa `locked_lat` / `locked_lon`.
   */
  useEffect(() => {
    fetchDashboard();

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          setPushSubscribed(Boolean(sub));
        })
        .catch(() => undefined);
    }
  }, [fetchDashboard]);

  function requestBrowserGpsOnce(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !('geolocation' in navigator)) {
        reject(new Error('Browser perangkat ini tidak mendukung GPS Geolocation.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      });
    });
  }

  async function handleFillHomeFromGps() {
    setActionBusy('gps_home');
    setFeedback(null);
    try {
      const pos = await requestBrowserGpsOnce();
      setHomeLatInput(pos.coords.latitude.toFixed(5));
      setHomeLonInput(pos.coords.longitude.toFixed(5));
      setFeedback({
        type: 'info',
        text: 'Koordinat GPS tertangkap. Klik "Simpan & Kunci Rumah" untuk mengunci.',
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Izin GPS ditolak atau waktu habis.';
      setFeedback({ type: 'error', text: `Gagal mengambil GPS: ${msg}` });
    } finally {
      setActionBusy(null);
    }
  }

  async function handleSaveHomeSetup(e: React.FormEvent) {
    e.preventDefault();
    const lat = Number(homeLatInput);
    const lon = Number(homeLonInput);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setFeedback({
        type: 'error',
        text: 'Masukkan angka koordinat Latitude dan Longitude yang valid.',
      });
      return;
    }

    setActionBusy('setup_home');
    setFeedback(null);
    try {
      const res = await fetch('/api/location/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'setup_home',
          lat,
          lon,
          label: homeLabelInput.trim() || 'Rumah',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Gagal menyimpan lokasi rumah.');
      }

      setShowHomeSetup(false);
      setFeedback({
        type: 'success',
        text: 'Lokasi Rumah berhasil disimpan & dikunci! Radar 30 km telah diperbarui.',
      });
      await fetchDashboard();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunci lokasi rumah.',
      });
    } finally {
      setActionBusy(null);
    }
  }

  /**
   * Tombol "Request Lokasi Baru" — satu-satunya jalur untuk mengambil GPS baru
   * dan menguncinya sebagai `travel_<lat_rounded>_<lon_rounded>`.
   */
  async function handleConfirmRequestNewLocation(e: React.FormEvent) {
    e.preventDefault();
    setActionBusy('lock_travel');
    setFeedback(null);

    try {
      const pos = await requestBrowserGpsOnce();
      const lat = Number(pos.coords.latitude.toFixed(5));
      const lon = Number(pos.coords.longitude.toFixed(5));

      const res = await fetch('/api/location/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'travel',
          lat,
          lon,
          label:
            travelLabelInput.trim() ||
            `Lokasi Baru (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Gagal mengunci lokasi baru.');
      }

      setShowTravelModal(false);
      setFeedback({
        type: 'success',
        text: `Lokasi baru (${lat.toFixed(4)}, ${lon.toFixed(4)}) berhasil dikunci dengan key "${json.settings.locked_location_key}". Riwayat rumah tetap aman terpisah.`,
      });
      await fetchDashboard();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengambil atau mengunci GPS lokasi baru.',
      });
    } finally {
      setActionBusy(null);
    }
  }

  /**
   * Tombol "Kunci ke Rumah" — mengembalikan koordinat aktif ke `home_lat` & `home_lon`
   * dengan `locked_location_key = 'home'`.
   */
  async function handleLockBackToHome() {
    setActionBusy('lock_home');
    setFeedback(null);

    try {
      const res = await fetch('/api/location/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'home' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Gagal mengembalikan kunci ke Rumah.');
      }

      setFeedback({
        type: 'success',
        text: 'Koordinat aktif berhasil dikembalikan & dikunci ke Rumah.',
      });
      await fetchDashboard();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunci ke Rumah.',
      });
    } finally {
      setActionBusy(null);
    }
  }

  /**
   * Tombol "Aktifkan Notifikasi" — mendaftarkan Web Push VAPID.
   */
  async function handleEnableNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setFeedback({
        type: 'error',
        text: 'Browser ini belum mendukung Web Push Notification.',
      });
      return;
    }

    if (!data?.vapidPublicKey) {
      setFeedback({
        type: 'error',
        text: 'NEXT_PUBLIC_VAPID_PUBLIC_KEY belum dikonfigurasi di server.',
      });
      return;
    }

    setActionBusy('enable_push');
    setFeedback(null);

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new Error('Izin notifikasi tidak diberikan pada browser.');
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(data.vapidPublicKey),
        });
      }

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub.toJSON()),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Gagal menyimpan langganan Web Push.');
      }

      setPushSubscribed(true);
      setFeedback({
        type: 'success',
        text: 'Notifikasi Web Push peringatan dini hujan berhasil diaktifkan!',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengaktifkan notifikasi.',
      });
    } finally {
      setActionBusy(null);
    }
  }

  async function handleManualRadarRefresh() {
    setActionBusy('refresh_radar');
    setFeedback(null);
    try {
      const res = await fetch('/api/weather/check-now', { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Gagal memperbarui radar.');
      }
      setFeedback({
        type: 'success',
        text: 'Radar 30 km diperbarui menggunakan koordinat terkunci saat ini.',
      });
      await fetchDashboard();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui cuaca.',
      });
    } finally {
      setActionBusy(null);
    }
  }

  async function handleSaveNotifyPreferences(e: React.FormEvent) {
    e.preventDefault();
    setActionBusy('save_prefs');
    setFeedback(null);
    try {
      const res = await fetch('/api/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quiet_start_hour: quietStart,
          quiet_end_hour: quietEnd,
          min_notify_status: minNotifyStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Gagal menyimpan preferensi.');
      }
      setShowNotifySettings(false);
      setFeedback({
        type: 'success',
        text: `Pengaturan jam senyap (${String(quietStart).padStart(2, '0')}.00–${String(quietEnd).padStart(2, '0')}.00 WIB) tersimpan.`,
      });
      await fetchDashboard();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setActionBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
        <p className="text-sm">Memuat Radar Peringatan Dini Hujan 30 km...</p>
      </div>
    );
  }

  const configured = data?.configured ?? false;
  const settings = data?.settings ?? null;
  const snap = data?.latestSnapshot ?? null;
  const centerSample = Array.isArray(snap?.sector_samples)
    ? snap.sector_samples.find((s) => s.sector === 'CENTER') ?? snap.sector_samples[0]
    : undefined;
  const bmkgMeta = centerSample?.bmkgMeta ?? null;
  const snapDropMeta = centerSample?.snapDropMeta ?? null;
  const isCenterRainingNow = Boolean(
    snap && (snap.center_rain_mm >= 0.15 || snap.origin_sector === 'CENTER')
  );
  const originRingKey =
    snap?.origin_sector && snap.origin_dist_km !== undefined
      ? formatSectorRingKey(
          snap.origin_sector,
          (snap.origin_dist_km === 15 || snap.origin_dist_km === 30
            ? snap.origin_dist_km
            : 0) as 0 | 15 | 30
        )
      : null;
  const isHomeLocked = settings?.locked_location_key === 'home';
  const hasHomeConfigured =
    settings?.home_lat !== null &&
    settings?.home_lat !== undefined &&
    settings?.home_lon !== null &&
    settings?.home_lon !== undefined;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-5">
      {/* Header PWA */}
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-500/30 bg-sky-500/15 text-sky-300">
            <Radar size={24} />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-50">
              Radar Hujan 30 km
            </h1>
            <p className="flex items-center gap-1 text-xs text-slate-400">
              <ShieldCheck size={13} className="text-emerald-400" />
              <span>Kunci Lokasi Manual · 0 Token AI Inti</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowNotifySettings((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
          title="Pengaturan Jam Senyap & Notifikasi"
        >
          <Settings size={15} />
          <span className="hidden sm:inline">Jam Senyap</span>
        </button>
      </header>

      {/* Peringatan jika Supabase belum diisi di .env.local */}
      {!configured ? (
        <div className="mb-5 rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-400" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-100">
                Konfigurasi Supabase Belum Terhubung
              </p>
              <p className="text-amber-200/90">
                Salin <code>.env.example</code> menjadi <code>.env.local</code>, jalankan skrip{' '}
                <code>supabase/schema.sql</code> pada Supabase SQL Editor, lalu isi{' '}
                <code>NEXT_PUBLIC_SUPABASE_URL</code> dan{' '}
                <code>SUPABASE_SERVICE_ROLE_KEY</code>.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Banner Feedback */}
      {feedback ? (
        <div
          className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
              : feedback.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                : 'border-sky-500/40 bg-sky-950/40 text-sky-200'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Panel Lokasi Terkunci & 3 Tombol Wajib */}
      <section className="mb-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg shadow-black/20">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
                <Lock size={11} className="text-sky-400" />
                LOKASI TERKUNCI
              </span>

              {settings?.location_locked ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isHomeLocked
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {isHomeLocked ? <Home size={11} /> : <Navigation size={11} />}
                  {isHomeLocked ? 'Mode Rumah' : `Mode Travel (${settings.locked_location_key})`}
                </span>
              ) : (
                <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                  Belum Disetup
                </span>
              )}
            </div>

            <h2 className="mt-2 text-base font-bold text-slate-100">
              {settings?.location_locked
                ? settings.locked_label
                : 'Setup Koordinat Rumah Diperlukan'}
            </h2>

            {settings?.location_locked &&
            settings.locked_lat !== null &&
            settings.locked_lon !== null ? (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1 font-mono text-slate-300">
                  <MapPin size={12} className="text-sky-400" />
                  {settings.locked_lat.toFixed(5)}, {settings.locked_lon.toFixed(5)}
                </span>
                {settings.location_updated_at ? (
                  <span>
                    · Dikunci{' '}
                    {new Date(settings.location_updated_at).toLocaleString('id-ID', {
                      timeZone: 'Asia/Jakarta',
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    WIB
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-400">
                Aplikasi tidak mengambil GPS otomatis saat dibuka. Tetapkan lokasi rumah Anda sekali di bawah.
              </p>
            )}
          </div>

          {hasHomeConfigured ? (
            <button
              type="button"
              onClick={() => setShowHomeSetup((v) => !v)}
              className="text-xs text-slate-400 underline hover:text-slate-200"
            >
              {showHomeSetup ? 'Tutup Edit Rumah' : 'Ubah Titik Rumah'}
            </button>
          ) : null}
        </div>

        {/* Tombol Aksi Utama sesuai spesifikasi */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            disabled={!configured || actionBusy !== null}
            onClick={() => setShowTravelModal((v) => !v)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
          >
            {actionBusy === 'lock_travel' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Navigation size={15} />
            )}
            <span>Request Lokasi Baru</span>
          </button>

          <button
            type="button"
            disabled={!configured || !hasHomeConfigured || isHomeLocked || actionBusy !== null}
            onClick={handleLockBackToHome}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-45"
          >
            {actionBusy === 'lock_home' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Home size={15} />
            )}
            <span>Kunci ke Rumah</span>
          </button>

          <button
            type="button"
            disabled={!configured || actionBusy !== null}
            onClick={handleEnableNotifications}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition disabled:opacity-50 ${
              pushSubscribed
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                : 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            {actionBusy === 'enable_push' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : pushSubscribed ? (
              <BellRing size={15} className="text-indigo-300" />
            ) : (
              <Bell size={15} />
            )}
            <span>{pushSubscribed ? 'Notifikasi Aktif' : 'Aktifkan Notifikasi'}</span>
          </button>
        </div>

        {/* Form Konfirmasi Request Lokasi Baru (Mode Travel) */}
        {showTravelModal ? (
          <form
            onSubmit={handleConfirmRequestNewLocation}
            className="mt-4 rounded-xl border border-sky-500/30 bg-slate-950/80 p-3.5"
          >
            <p className="text-xs font-semibold text-sky-300">
              Kunci Koordinat GPS Baru (Mode Bepergian)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Mengambil GPS saat ini satu kali lalu menyimpan ke{' '}
              <code>travel_&lt;lat&gt;_&lt;lon&gt;</code> agar riwayat rumah tidak tercampur.
            </p>
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={travelLabelInput}
                onChange={(e) => setTravelLabelInput(e.target.value)}
                placeholder="Label lokasi (misal: Kantor / Stasiun)"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={actionBusy !== null}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {actionBusy === 'lock_travel' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Lock size={14} />
                  )}
                  <span>Ambil GPS &amp; Kunci</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowTravelModal(false)}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Batal
                </button>
              </div>
            </div>
          </form>
        ) : null}

        {/* Form Setup Awal / Edit Lokasi Rumah */}
        {showHomeSetup ? (
          <form
            onSubmit={handleSaveHomeSetup}
            className="mt-4 space-y-3 rounded-xl border border-emerald-500/30 bg-slate-950/85 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-emerald-300">
                  Setup Koordinat Rumah (`locked_location_key = &apos;home&apos;`)
                </p>
                <p className="text-[11px] text-slate-400">
                  Cron 1 jam akan selalu memantau titik terkunci tanpa bergantung pada browser.
                </p>
              </div>
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={handleFillHomeFromGps}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
              >
                {actionBusy === 'gps_home' ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <MapPin size={13} />
                )}
                <span>Isi dari GPS Saat Ini</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Label Rumah
                </label>
                <input
                  type="text"
                  value={homeLabelInput}
                  onChange={(e) => setHomeLabelInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  placeholder="Rumah"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Latitude (contoh: -7.25747)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={homeLatInput}
                  onChange={(e) => setHomeLatInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  placeholder="-7.25747"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Longitude (contoh: 112.75209)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={homeLonInput}
                  onChange={(e) => setHomeLonInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  placeholder="112.75209"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              {hasHomeConfigured ? (
                <button
                  type="button"
                  onClick={() => setShowHomeSetup(false)}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Tutup
                </button>
              ) : null}
              <button
                type="submit"
                disabled={!configured || actionBusy !== null}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {actionBusy === 'setup_home' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Lock size={14} />
                )}
                <span>Simpan &amp; Kunci Rumah</span>
              </button>
            </div>
          </form>
        ) : null}

        {/* Panel Pengaturan Jam Senyap */}
        {showNotifySettings ? (
          <form
            onSubmit={handleSaveNotifyPreferences}
            className="mt-4 space-y-3 rounded-xl border border-slate-700 bg-slate-950/90 p-3.5"
          >
            <p className="text-xs font-semibold text-slate-200">
              Pengaturan Jam Senyap &amp; Ambang Peringatan Web Push
            </p>
            <p className="text-[11px] text-slate-400">
              Selama jam senyap, notifikasi hanya dikirim jika status mencapai{' '}
              <strong>Hujan Lebat (`heavy_rain`) ke atas</strong>.
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Mulai Senyap (Jam WIB)
                </label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={quietStart}
                  onChange={(e) => setQuietStart(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Selesai Senyap (Jam WIB)
                </label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Ambang Minimum Normal
                </label>
                <select
                  value={minNotifyStatus}
                  onChange={(e) =>
                    setMinNotifyStatus(
                      e.target.value as Exclude<WeatherStatus, 'none'>
                    )
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="drizzle">Gerimis ke atas</option>
                  <option value="light_rain">Hujan Ringan ke atas</option>
                  <option value="heavy_rain">Hujan Lebat ke atas</option>
                  <option value="very_heavy_rain">Hujan Sangat Lebat ke atas</option>
                  <option value="storm">Hanya Badai Petir</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNotifySettings(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={actionBusy !== null}
                className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                Simpan Preferensi
              </button>
            </div>
          </form>
        ) : null}
      </section>

      {/* Navigasi Tab: Radar Keputusan vs Riwayat Harian */}
      <div className="mb-4 grid grid-cols-2 rounded-2xl border border-slate-800 bg-slate-900/90 p-1">
        <button
          type="button"
          onClick={() => setActiveTab('radar')}
          className={`inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
            activeTab === 'radar'
              ? 'bg-slate-800 text-sky-300 shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Radar size={15} />
          <span>Keputusan Radar</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
            activeTab === 'history'
              ? 'bg-slate-800 text-sky-300 shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <History size={15} />
          <span>Riwayat Harian</span>
        </button>
      </div>

      {activeTab === 'radar' ? (
        <div className="space-y-4">
          {/* Kartu Keputusan Utama */}
          <section
            className={`rounded-2xl border p-5 shadow-xl ${
              snap ? STATUS_CARD_STYLE[snap.status] : 'border-slate-800 bg-slate-900/70'
            }`}
          >
            {snap ? (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <WeatherIcon status={snap.status} size="xl" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Status Peringatan
                        </span>
                        {isCenterRainingNow ? (
                          <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-xs font-bold text-sky-200">
                            Sedang berlangsung
                          </span>
                        ) : snap.eta_window ? (
                          <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-xs font-bold text-sky-200">
                            ETA {snap.eta_window}
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                            Radius 30 km Aman
                          </span>
                        )}
                      </div>

                      <h2 className="mt-1 text-xl font-extrabold text-slate-50">
                        {STATUS_LABELS_ID[snap.status]}
                      </h2>

                      <p className="mt-0.5 text-xs text-slate-400">
                        Pembaruan terakhir:{' '}
                        {new Date(snap.checked_at).toLocaleString('id-ID', {
                          timeZone: 'Asia/Jakarta',
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: 'short',
                        })}{' '}
                        WIB
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={handleManualRadarRefresh}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    title="Cek ulang cuaca pada koordinat terkunci"
                  >
                    <RefreshCw
                      size={14}
                      className={actionBusy === 'refresh_radar' ? 'animate-spin text-sky-400' : ''}
                    />
                    <span className="hidden sm:inline">Cek Ulang</span>
                  </button>
                </div>

                {/* Ringkasan Deterministik 0-Token AI */}
                <p className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5 text-sm leading-relaxed text-slate-200">
                  {snap.summary_text}
                </p>

                {/* Grid Metrik Vektor Radar */}
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Compass size={13} className="text-sky-400" />
                      <span>Ring / Bucket Asal</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-slate-100">
                      {snap.origin_sector
                        ? `${SECTOR_LABELS_ID[snap.origin_sector]}`
                        : 'Aman'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {originRingKey
                        ? `Ring ${originRingKey} · ${snap.origin_dist_km} km`
                        : '0 km (pusat)'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Wind size={13} className="text-cyan-400" />
                      <span>Kecepatan Angin</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-slate-100">
                      {snap.wind_kmh} km/jam
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Gust {snap.gust_kmh} km/jam
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Droplets size={13} className="text-blue-400" />
                      <span>Tren Sel Awan</span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-sm font-bold text-slate-100">
                      {snap.cloud_trend === 'growing' ? (
                        <>
                          <TrendingUp size={15} className="text-amber-400" />
                          <span>Tumbuh</span>
                        </>
                      ) : snap.cloud_trend === 'decaying' ? (
                        <>
                          <TrendingDown size={15} className="text-emerald-400" />
                          <span>Meluruh</span>
                        </>
                      ) : (
                        <span>Stabil</span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Pusat {snap.center_rain_mm} mm · Sektor {snap.max_sector_rain_mm} mm
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Thermometer size={13} className="text-orange-400" />
                      <span>Suhu &amp; Lembap</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-slate-100">
                      {snap.temp_c ?? '-'}°C · {snap.humidity_pct ?? '-'}%
                    </p>
                    <p className="text-[11px] text-slate-400">Titik terkunci</p>
                  </div>
                </div>

                {/* Kotak AI Saran Praktis (Hanya muncul saat status >= heavy_rain) */}
                {snap.ai_advice ? (
                  <div className="mt-4 rounded-xl border border-indigo-500/35 bg-indigo-950/40 p-3.5">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
                      <Sparkles size={14} />
                      <span>Saran Praktis AI (Gemini Flash-Lite)</span>
                    </div>
                    <p className="text-xs leading-relaxed text-indigo-100">
                      {snap.ai_advice}
                    </p>
                  </div>
                ) : null}

                {/* Guardrail Audit Snap-Drop (penurunan drastis hujan lebat ke ~0 mm/jam dalam 1-2 jam) */}
                {snapDropMeta?.detected && snapDropMeta.note ? (
                  <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/35 p-3.5">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                      <AlertTriangle size={14} />
                      <span>Audit Snap-Drop Model Grid</span>
                    </div>
                    <p className="text-xs leading-relaxed text-rose-100">
                      {snapDropMeta.note}
                    </p>
                  </div>
                ) : null}

                {/* Kotak Peringatan Dini Resmi BMKG (Selalu tampil agar cakupan wilayah transparan) */}
                <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-950/35 p-3.5">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                      <AlertTriangle size={14} />
                      <span>Peringatan Dini Resmi BMKG</span>
                    </div>
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                      {bmkgMeta?.scope === 'local_sidoarjo_surabaya_gresik'
                        ? 'Cakupan: Sidoarjo / Surabaya / Gresik (WIB)'
                        : 'Cakupan Regional'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-amber-100">
                    {bmkgMeta?.displayMessage ||
                      snap.bmkg_warning ||
                      'Tidak ada peringatan spesifik Sidoarjo/Surabaya/Gresik'}
                  </p>
                  {bmkgMeta?.regionalNote ? (
                    <p className="mt-1 text-[11px] text-amber-200/80">
                      {bmkgMeta.regionalNote}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    Sumber peta di bawah: estimasi grid 17 titik Open-Meteo (bukan citra CMAX radar Juanda).
                  </p>
                </div>
              </>
            ) : (
              <div className="py-6 text-center">
                <p className="text-sm font-semibold text-slate-200">
                  Belum Ada Snapshot Cuaca pada Lokasi Ini
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {settings?.location_locked
                    ? 'Klik tombol di bawah untuk mengambil analisis radar 30 km pertama.'
                    : 'Simpan & kunci lokasi rumah terlebih dahulu untuk memulai pemantauan radar 30 km.'}
                </p>
                {settings?.location_locked ? (
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={handleManualRadarRefresh}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                  >
                    {actionBusy === 'refresh_radar' ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <RefreshCw size={15} />
                    )}
                    <span>Ambil Radar 30 km Sekarang</span>
                  </button>
                ) : null}
              </div>
            )}
          </section>

          {/* Visualisasi Peta Vektor Radar 17 Titik */}
          {snap && Array.isArray(snap.sector_samples) && snap.sector_samples.length > 0 ? (
            <RadarCompass
              samples={snap.sector_samples}
              originSector={snap.origin_sector}
              originDistKm={snap.origin_dist_km}
              windDeg={snap.wind_deg}
              windKmh={snap.wind_kmh}
            />
          ) : null}
        </div>
      ) : (
        <DailyHistoryTab
          dailySummaries={data?.dailySummaries ?? []}
          recentSnapshots={data?.recentSnapshots ?? []}
          activeLocationKey={settings?.locked_location_key ?? 'home'}
          activeLocationLabel={settings?.locked_label ?? 'Rumah'}
          historyScope={historyScope}
          onChangeScope={(nextScope) => {
            setHistoryScope(nextScope);
            fetchDashboard(nextScope);
          }}
        />
      )}
    </main>
  );
}

export default DashboardClient;
