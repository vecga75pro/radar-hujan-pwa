'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Home,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  RefreshCw,
  Settings,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatSectorRingKey, SECTOR_LABELS_ID } from '@/lib/geo';
import { dedupeHourlySnapshotsByHour } from '@/lib/snapshot-utils';
import {
  DailySummary,
  HourlySnapshot,
  UserSettings,
  WeatherStatus,
} from '@/lib/types';
import { STATUS_LABELS_ID } from '@/lib/weather-engine';
import DailyHistoryTab from './DailyHistoryTab';
import RadarCompass from './RadarCompass';
import WeatherGlyph from './WeatherGlyph';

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

function getStatusBadgeStyle(status: WeatherStatus): {
  color: string;
  bg: string;
} {
  switch (status) {
    case 'none':
      return { color: 'var(--ios-green)', bg: 'var(--ios-tint-green-bg)' };
    case 'drizzle':
    case 'light_rain':
      return { color: 'var(--ios-blue)', bg: 'var(--ios-tint-blue-bg)' };
    case 'heavy_rain':
    case 'very_heavy_rain':
      return { color: 'var(--ios-orange)', bg: 'var(--ios-tint-orange-bg)' };
    case 'storm':
      return { color: 'var(--ios-red)', bg: 'var(--ios-tint-red-bg)' };
  }
}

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
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());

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

    // Segarkan indikator umur snapshot tiap 60 detik (0 API call, 0 token AI)
    const timer = window.setInterval(() => {
      setNowTickMs(Date.now());
    }, 60_000);

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          setPushSubscribed(Boolean(sub));
        })
        .catch(() => undefined);
    }

    return () => window.clearInterval(timer);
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
        text: 'Koordinat GPS tertangkap. Ketuk "Simpan & Kunci Rumah" untuk mengunci.',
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
        text: 'Lokasi Rumah berhasil disimpan & dikunci.',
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
        text: `Lokasi baru (${lat.toFixed(4)}, ${lon.toFixed(4)}) dikunci sebagai "${json.settings.locked_location_key}".`,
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
        text: 'Koordinat aktif dikembalikan & dikunci ke Rumah.',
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
        text: 'Notifikasi Web Push berhasil diaktifkan.',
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
        text: 'Radar diperbarui memakai koordinat terkunci saat ini.',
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
        text: `Jam senyap (${String(quietStart).padStart(2, '0')}.00–${String(quietEnd).padStart(2, '0')}.00 WIB) tersimpan.`,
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
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 text-[var(--ios-secondary)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--ios-blue)]" />
        <p className="text-[14px]">Memuat Radar Hujan 30 km...</p>
      </div>
    );
  }

  const configured = data?.configured ?? false;
  const settings = data?.settings ?? null;
  const snap = data?.latestSnapshot ?? null;
  const centerSample = Array.isArray(snap?.sector_samples)
    ? snap.sector_samples.find((s) => s.sector === 'CENTER') ??
      snap.sector_samples[0]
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

  const bmkgDisplayMessage =
    bmkgMeta?.displayMessage ||
    snap?.bmkg_warning ||
    'Tidak ada peringatan spesifik Sidoarjo/Surabaya/Gresik';
  const isBmkgQuiet =
    bmkgDisplayMessage ===
      'Tidak ada peringatan spesifik Sidoarjo/Surabaya/Gresik' &&
    !bmkgMeta?.hasLocalMatch;
  const hasSnapDrop = Boolean(snapDropMeta?.detected && snapDropMeta.note);

  const snapshotAgeMinutes = snap
    ? Math.max(0, Math.floor((nowTickMs - new Date(snap.checked_at).getTime()) / 60_000))
    : null;
  const isSnapshotStale = snapshotAgeMinutes !== null && snapshotAgeMinutes > 75;
  const recentAudit = dedupeHourlySnapshotsByHour(data?.recentSnapshots ?? [], 'desc');

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      {/* Header bergaya iOS Large Title */}
      <header className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[var(--ios-label)]">
            Radar Hujan
          </h1>
          <p className="text-[13px] text-[var(--ios-secondary)]">
            Pemantau pribadi radius 30 km · Kunci lokasi manual
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNotifySettings((v) => !v)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--ios-surface)] text-[var(--ios-blue)] border border-[var(--ios-separator)] transition active:opacity-70"
          title="Pengaturan Jam Senyap & Notifikasi"
          aria-label="Pengaturan Jam Senyap"
        >
          <Settings size={18} />
        </button>
      </header>

      {/* Banner jika Supabase belum dikonfigurasi */}
      {!configured ? (
        <div
          className="mb-4 rounded-2xl border px-4 py-3 text-[13px]"
          style={{
            borderColor: 'var(--ios-orange)',
            backgroundColor: 'var(--ios-tint-orange-bg)',
            color: 'var(--ios-label)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              size={18}
              className="mt-0.5 shrink-0"
              style={{ color: 'var(--ios-orange)' }}
            />
            <div>
              <p className="font-semibold">Konfigurasi Supabase Belum Terhubung</p>
              <p className="mt-0.5 text-[12px] text-[var(--ios-secondary)]">
                Salin <code>.env.example</code> menjadi <code>.env.local</code>, jalankan{' '}
                <code>supabase/schema.sql</code>, lalu isi URL &amp; Service Role Key.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Feedback Banner */}
      {feedback ? (
        <div
          className="mb-4 rounded-2xl border px-4 py-2.5 text-[13px]"
          style={{
            borderColor:
              feedback.type === 'success'
                ? 'var(--ios-green)'
                : feedback.type === 'error'
                  ? 'var(--ios-red)'
                  : 'var(--ios-blue)',
            backgroundColor:
              feedback.type === 'success'
                ? 'var(--ios-tint-green-bg)'
                : feedback.type === 'error'
                  ? 'var(--ios-tint-red-bg)'
                  : 'var(--ios-tint-blue-bg)',
            color: 'var(--ios-label)',
          }}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Segmented Control iOS */}
      <div
        className="mb-4 grid grid-cols-2 rounded-[10px] p-[2px]"
        style={{ backgroundColor: 'var(--ios-segment-bg)' }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('radar')}
          className="rounded-[8px] py-1.5 text-[13px] font-semibold transition"
          style={
            activeTab === 'radar'
              ? {
                  backgroundColor: 'var(--ios-segment-active)',
                  color: 'var(--ios-label)',
                  boxShadow: 'var(--ios-segment-shadow)',
                }
              : { color: 'var(--ios-secondary)' }
          }
        >
          Keputusan Radar
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className="rounded-[8px] py-1.5 text-[13px] font-semibold transition"
          style={
            activeTab === 'history'
              ? {
                  backgroundColor: 'var(--ios-segment-active)',
                  color: 'var(--ios-label)',
                  boxShadow: 'var(--ios-segment-shadow)',
                }
              : { color: 'var(--ios-secondary)' }
          }
        >
          Riwayat Harian
        </button>
      </div>

      {/* Pengaturan Jam Senyap (Collapsible Grouped Card) */}
      {showNotifySettings ? (
        <form
          onSubmit={handleSaveNotifyPreferences}
          className="ios-card mb-4 overflow-hidden"
        >
          <div className="border-b ios-divider px-4 py-3">
            <p className="text-[15px] font-semibold text-[var(--ios-label)]">
              Jam Senyap &amp; Ambang Notifikasi
            </p>
            <p className="text-[12px] text-[var(--ios-secondary)]">
              Saat jam senyap, notifikasi hanya dikirim untuk hujan lebat ke atas.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 px-4 py-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[12px] text-[var(--ios-secondary)]">
                Mulai (WIB)
              </label>
              <input
                type="number"
                min={0}
                max={23}
                value={quietStart}
                onChange={(e) => setQuietStart(Number(e.target.value))}
                className="ios-tabular w-full rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-elevated)] px-3 py-2 text-[14px] text-[var(--ios-label)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] text-[var(--ios-secondary)]">
                Selesai (WIB)
              </label>
              <input
                type="number"
                min={0}
                max={23}
                value={quietEnd}
                onChange={(e) => setQuietEnd(Number(e.target.value))}
                className="ios-tabular w-full rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-elevated)] px-3 py-2 text-[14px] text-[var(--ios-label)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] text-[var(--ios-secondary)]">
                Ambang Normal
              </label>
              <select
                value={minNotifyStatus}
                onChange={(e) =>
                  setMinNotifyStatus(
                    e.target.value as Exclude<WeatherStatus, 'none'>
                  )
                }
                className="w-full rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-elevated)] px-3 py-2 text-[14px] text-[var(--ios-label)] focus:outline-none"
              >
                <option value="drizzle">Gerimis ke atas</option>
                <option value="light_rain">Hujan Ringan ke atas</option>
                <option value="heavy_rain">Hujan Lebat ke atas</option>
                <option value="very_heavy_rain">Sangat Lebat ke atas</option>
                <option value="storm">Hanya Badai Petir</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t ios-divider px-4 py-2.5">
            <button
              type="button"
              onClick={() => setShowNotifySettings(false)}
              className="rounded-[10px] px-3 py-1.5 text-[13px] font-medium text-[var(--ios-secondary)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={actionBusy !== null}
              className="rounded-[10px] px-4 py-1.5 text-[13px] font-semibold text-white"
              style={{ backgroundColor: 'var(--ios-blue)' }}
            >
              Simpan
            </button>
          </div>
        </form>
      ) : null}

      {activeTab === 'radar' ? (
        <div className="space-y-4">
          {/* KARTU UTAMA: Keputusan Cuaca Saat Ini */}
          <section className="ios-card overflow-hidden">
            {snap ? (
              <>
                <div className="flex items-start justify-between gap-3 px-4 py-4">
                  <div className="flex items-center gap-3.5">
                    <WeatherGlyph status={snap.status} size={46} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="ios-tabular inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
                          style={{
                            color: getStatusBadgeStyle(snap.status).color,
                            backgroundColor: getStatusBadgeStyle(snap.status).bg,
                          }}
                        >
                          {isCenterRainingNow
                            ? 'Sedang berlangsung'
                            : snap.eta_window
                              ? `ETA ${snap.eta_window}`
                              : 'Radius 30 km aman'}
                        </span>
                      </div>
                      <h2 className="mt-1 text-[22px] font-bold tracking-tight text-[var(--ios-label)]">
                        {STATUS_LABELS_ID[snap.status]}
                      </h2>
                      <p className="ios-tabular mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--ios-secondary)]">
                        <span>
                          Diperbarui{' '}
                          {new Date(snap.checked_at).toLocaleString('id-ID', {
                            timeZone: 'Asia/Jakarta',
                            hour: '2-digit',
                            minute: '2-digit',
                            day: '2-digit',
                            month: 'short',
                          })}{' '}
                          WIB
                        </span>
                        {snapshotAgeMinutes !== null ? (
                          <span
                            className="ios-tabular rounded-full px-2 py-0.5 text-[10px] font-semibold"
                            style={
                              isSnapshotStale
                                ? {
                                    color: 'var(--ios-orange)',
                                    backgroundColor: 'var(--ios-tint-orange-bg)',
                                  }
                                : {
                                    color: 'var(--ios-secondary)',
                                    backgroundColor: 'var(--ios-elevated)',
                                  }
                            }
                          >
                            {snapshotAgeMinutes < 2
                              ? 'Baru saja'
                              : `${snapshotAgeMinutes} mnt lalu`}
                          </span>
                        ) : null}
                        {recentAudit.conflictCount > 0 ? (
                          <span
                            className="ios-tabular rounded-full px-2 py-0.5 text-[10px] font-semibold"
                            style={{
                              color: 'var(--ios-red)',
                              backgroundColor: 'var(--ios-tint-red-bg)',
                            }}
                          >
                            {recentAudit.conflictCount} selisih di jam sama
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={handleManualRadarRefresh}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--ios-elevated)] text-[var(--ios-blue)] transition active:opacity-70 disabled:opacity-40"
                    title="Cek ulang cuaca pada koordinat terkunci"
                    aria-label="Cek ulang radar"
                  >
                    <RefreshCw
                      size={16}
                      className={actionBusy === 'refresh_radar' ? 'animate-spin' : ''}
                    />
                  </button>
                </div>

                <div className="border-t ios-divider px-4 py-3">
                  <p className="text-[14px] leading-relaxed text-[var(--ios-label)]">
                    {snap.summary_text}
                  </p>
                </div>

                {/* Inset Grouped Metrics 2x2 dengan garis tipis */}
                <div className="grid grid-cols-2 border-t ios-divider">
                  <div className="border-b border-r ios-divider px-4 py-3">
                    <p className="text-[12px] text-[var(--ios-secondary)]">
                      Suhu &amp; Kelembapan
                    </p>
                    <p className="ios-tabular mt-0.5 text-[18px] font-semibold text-[var(--ios-label)]">
                      {snap.temp_c ?? '-'}°C
                    </p>
                    <p className="ios-tabular text-[12px] text-[var(--ios-secondary)]">
                      Lembap {snap.humidity_pct ?? '-'}%
                    </p>
                  </div>

                  <div className="border-b ios-divider px-4 py-3">
                    <p className="text-[12px] text-[var(--ios-secondary)]">
                      Kecepatan Angin
                    </p>
                    <p className="ios-tabular mt-0.5 text-[18px] font-semibold text-[var(--ios-label)]">
                      {snap.wind_kmh} km/j
                    </p>
                    <p className="ios-tabular text-[12px] text-[var(--ios-secondary)]">
                      Gust {snap.gust_kmh} km/j
                    </p>
                  </div>

                  <div className="border-r ios-divider px-4 py-3">
                    <p className="text-[12px] text-[var(--ios-secondary)]">
                      Ring / Bucket Asal
                    </p>
                    <p className="mt-0.5 text-[15px] font-semibold text-[var(--ios-label)]">
                      {snap.origin_sector
                        ? SECTOR_LABELS_ID[snap.origin_sector]
                        : 'Aman'}
                    </p>
                    <p className="ios-tabular text-[12px] text-[var(--ios-secondary)]">
                      {originRingKey
                        ? `Ring ${originRingKey} · ${snap.origin_dist_km} km`
                        : '0 km (pusat)'}
                    </p>
                  </div>

                  <div className="px-4 py-3">
                    <p className="text-[12px] text-[var(--ios-secondary)]">
                      Tren Sel Awan
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[15px] font-semibold text-[var(--ios-label)]">
                      {snap.cloud_trend === 'growing' ? (
                        <>
                          <TrendingUp
                            size={15}
                            style={{ color: 'var(--ios-orange)' }}
                          />
                          <span>Tumbuh</span>
                        </>
                      ) : snap.cloud_trend === 'decaying' ? (
                        <>
                          <TrendingDown
                            size={15}
                            style={{ color: 'var(--ios-green)' }}
                          />
                          <span>Meluruh</span>
                        </>
                      ) : (
                        <span>Stabil</span>
                      )}
                    </p>
                    <p className="ios-tabular text-[12px] text-[var(--ios-secondary)]">
                      Pusat {snap.center_rain_mm} · Sektor {snap.max_sector_rain_mm} mm
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="px-4 py-8 text-center">
                <p className="text-[15px] font-semibold text-[var(--ios-label)]">
                  Belum Ada Snapshot Cuaca
                </p>
                <p className="mt-1 text-[13px] text-[var(--ios-secondary)]">
                  {settings?.location_locked
                    ? 'Ketuk tombol di bawah untuk mengambil data radar pertama.'
                    : 'Simpan & kunci lokasi rumah terlebih dahulu.'}
                </p>
                {settings?.location_locked ? (
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={handleManualRadarRefresh}
                    className="mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold text-white"
                    style={{ backgroundColor: 'var(--ios-blue)' }}
                  >
                    {actionBusy === 'refresh_radar' ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                    <span>Ambil Radar Sekarang</span>
                  </button>
                ) : null}
              </div>
            )}
          </section>

          {/* Guardrail Audit Snap-Drop — mencolok HANYA jika detected = true */}
          {hasSnapDrop && snapDropMeta?.note ? (
            <section
              className="rounded-2xl border px-4 py-3"
              style={{
                borderColor: 'var(--ios-red)',
                backgroundColor: 'var(--ios-tint-red-bg)',
              }}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  size={18}
                  className="mt-0.5 shrink-0"
                  style={{ color: 'var(--ios-red)' }}
                />
                <div>
                  <p className="text-[13px] font-semibold text-[var(--ios-label)]">
                    Audit Snap-Drop Model Grid
                  </p>
                  <p className="ios-tabular mt-0.5 text-[12px] leading-relaxed text-[var(--ios-label)]">
                    {snapDropMeta.note}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* Kartu Peringatan BMKG — tenang 1 baris saat aman, mencolok saat ada peringatan lokal */}
          {snap ? (
            isBmkgQuiet ? (
              <section className="ios-card flex items-start justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <CheckCircle2
                    size={16}
                    className="mt-0.5 shrink-0"
                    style={{ color: 'var(--ios-green)' }}
                  />
                  <div className="min-w-0">
                    <p className="break-words text-[13px] font-medium leading-snug text-[var(--ios-label)]">
                      BMKG: {bmkgDisplayMessage}
                    </p>
                    {bmkgMeta?.regionalNote ? (
                      <p className="mt-0.5 break-words text-[11px] leading-relaxed text-[var(--ios-secondary)]">
                        {bmkgMeta.regionalNote}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span className="mt-0.5 shrink-0 rounded-full bg-[var(--ios-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--ios-secondary)]">
                  WIB
                </span>
              </section>
            ) : (
              <section
                className="rounded-2xl border px-4 py-3.5"
                style={{
                  borderColor: 'var(--ios-orange)',
                  backgroundColor: 'var(--ios-tint-orange-bg)',
                }}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    size={18}
                    className="mt-0.5 shrink-0"
                    style={{ color: 'var(--ios-orange)' }}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13px] font-semibold text-[var(--ios-label)]">
                        Peringatan Dini BMKG
                      </p>
                      <span className="rounded-full bg-[var(--ios-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--ios-secondary)]">
                        {bmkgMeta?.scope === 'local_sidoarjo_surabaya_gresik'
                          ? 'Sidoarjo / Surabaya / Gresik (WIB)'
                          : 'Regional'}
                      </span>
                    </div>
                    <p className="ios-tabular mt-1 text-[13px] leading-relaxed text-[var(--ios-label)]">
                      {bmkgDisplayMessage}
                    </p>
                    {bmkgMeta?.regionalNote ? (
                      <p className="mt-1 text-[11px] text-[var(--ios-secondary)]">
                        {bmkgMeta.regionalNote}
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>
            )
          ) : null}

          {/* Peta Vektor Radar 30 km (Instrumen iOS polos) */}
          {snap &&
          Array.isArray(snap.sector_samples) &&
          snap.sector_samples.length > 0 ? (
            <RadarCompass
              samples={snap.sector_samples}
              originSector={snap.origin_sector}
              originDistKm={snap.origin_dist_km}
              windDeg={snap.wind_deg}
              windKmh={snap.wind_kmh}
            />
          ) : null}

          {/* Panel Lokasi Terkunci (Inset Grouped) */}
          <section className="ios-card overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--ios-secondary)]">
                  <Lock size={12} style={{ color: 'var(--ios-blue)' }} />
                  <span>
                    {settings?.location_locked
                      ? isHomeLocked
                        ? 'Lokasi Terkunci · Rumah'
                        : `Lokasi Terkunci · Travel (${settings.locked_location_key})`
                      : 'Lokasi Belum Disetup'}
                  </span>
                </div>
                <p className="mt-0.5 text-[16px] font-semibold text-[var(--ios-label)]">
                  {settings?.location_locked
                    ? settings.locked_label
                    : 'Setup Koordinat Rumah'}
                </p>
                {settings?.location_locked &&
                settings.locked_lat !== null &&
                settings.locked_lon !== null ? (
                  <p className="ios-tabular mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-[var(--ios-secondary)]">
                    <MapPin size={12} />
                    <span>
                      {settings.locked_lat.toFixed(5)},{' '}
                      {settings.locked_lon.toFixed(5)}
                    </span>
                    {settings.location_updated_at ? (
                      <span>
                        · Dikunci{' '}
                        {new Date(settings.location_updated_at).toLocaleString(
                          'id-ID',
                          {
                            timeZone: 'Asia/Jakarta',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          }
                        )}{' '}
                        WIB
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </div>

              {hasHomeConfigured ? (
                <button
                  type="button"
                  onClick={() => setShowHomeSetup((v) => !v)}
                  className="shrink-0 text-[13px] font-medium"
                  style={{ color: 'var(--ios-blue)' }}
                >
                  {showHomeSetup ? 'Tutup' : 'Ubah'}
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 divide-y ios-divider border-t sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <button
                type="button"
                disabled={!configured || actionBusy !== null}
                onClick={() => setShowTravelModal((v) => !v)}
                className="flex items-center justify-center gap-2 px-3 py-3 text-[13px] font-semibold transition active:opacity-60 disabled:opacity-40"
                style={{ color: 'var(--ios-blue)' }}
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
                disabled={
                  !configured ||
                  !hasHomeConfigured ||
                  isHomeLocked ||
                  actionBusy !== null
                }
                onClick={handleLockBackToHome}
                className="flex items-center justify-center gap-2 px-3 py-3 text-[13px] font-semibold transition active:opacity-60 disabled:opacity-35"
                style={{ color: 'var(--ios-green)' }}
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
                className="flex items-center justify-center gap-2 px-3 py-3 text-[13px] font-semibold transition active:opacity-60 disabled:opacity-40"
                style={{
                  color: pushSubscribed
                    ? 'var(--ios-green)'
                    : 'var(--ios-blue)',
                }}
              >
                {actionBusy === 'enable_push' ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : pushSubscribed ? (
                  <BellRing size={15} />
                ) : (
                  <Bell size={15} />
                )}
                <span>
                  {pushSubscribed ? 'Notifikasi Aktif' : 'Aktifkan Notifikasi'}
                </span>
              </button>
            </div>

            {showTravelModal ? (
              <form
                onSubmit={handleConfirmRequestNewLocation}
                className="border-t ios-divider bg-[var(--ios-elevated)] px-4 py-3.5"
              >
                <p className="text-[13px] font-semibold text-[var(--ios-label)]">
                  Kunci Koordinat GPS Baru
                </p>
                <p className="mt-0.5 text-[12px] text-[var(--ios-secondary)]">
                  Mengambil GPS satu kali dan menyimpan ke{' '}
                  <code>travel_&lt;lat&gt;_&lt;lon&gt;</code>.
                </p>
                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={travelLabelInput}
                    onChange={(e) => setTravelLabelInput(e.target.value)}
                    placeholder="Label lokasi"
                    className="flex-1 rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2 text-[14px] text-[var(--ios-label)] focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={actionBusy !== null}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
                      style={{ backgroundColor: 'var(--ios-blue)' }}
                    >
                      <span>Ambil &amp; Kunci</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTravelModal(false)}
                      className="rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2 text-[13px] text-[var(--ios-secondary)]"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              </form>
            ) : null}

            {showHomeSetup ? (
              <form
                onSubmit={handleSaveHomeSetup}
                className="space-y-3 border-t ios-divider bg-[var(--ios-elevated)] px-4 py-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-[var(--ios-label)]">
                    Setup Koordinat Rumah
                  </p>
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={handleFillHomeFromGps}
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--ios-blue)' }}
                  >
                    {actionBusy === 'gps_home'
                      ? 'Mengambil GPS...'
                      : 'Isi dari GPS Saat Ini'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={homeLabelInput}
                    onChange={(e) => setHomeLabelInput(e.target.value)}
                    placeholder="Label Rumah"
                    className="rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2 text-[14px] text-[var(--ios-label)] focus:outline-none"
                  />
                  <input
                    type="number"
                    step="any"
                    required
                    value={homeLatInput}
                    onChange={(e) => setHomeLatInput(e.target.value)}
                    placeholder="Latitude"
                    className="ios-tabular rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2 text-[14px] text-[var(--ios-label)] focus:outline-none"
                  />
                  <input
                    type="number"
                    step="any"
                    required
                    value={homeLonInput}
                    onChange={(e) => setHomeLonInput(e.target.value)}
                    placeholder="Longitude"
                    className="ios-tabular rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-2 text-[14px] text-[var(--ios-label)] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  {hasHomeConfigured ? (
                    <button
                      type="button"
                      onClick={() => setShowHomeSetup(false)}
                      className="rounded-[10px] border border-[var(--ios-separator)] bg-[var(--ios-surface)] px-3 py-1.5 text-[13px] text-[var(--ios-secondary)]"
                    >
                      Tutup
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    disabled={!configured || actionBusy !== null}
                    className="rounded-[10px] px-4 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
                    style={{ backgroundColor: 'var(--ios-green)' }}
                  >
                    Simpan &amp; Kunci Rumah
                  </button>
                </div>
              </form>
            ) : null}
          </section>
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
