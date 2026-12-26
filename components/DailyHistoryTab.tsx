'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Droplets,
  Home,
  Loader2,
  Navigation,
  Wind,
} from 'lucide-react';
import { SECTOR_LABELS_ID } from '@/lib/geo';
import { DailySummary, HourlySnapshot } from '@/lib/types';
import { STATUS_LABELS_ID } from '@/lib/weather-engine';
import WeatherIcon from './WeatherIcon';

interface DailyHistoryTabProps {
  dailySummaries: DailySummary[];
  recentSnapshots: HourlySnapshot[];
  activeLocationKey: string;
  activeLocationLabel: string;
  historyScope: 'active' | 'all';
  onChangeScope: (scope: 'active' | 'all') => void;
}

export function DailyHistoryTab({
  dailySummaries,
  recentSnapshots,
  activeLocationKey,
  activeLocationLabel,
  historyScope,
  onChangeScope,
}: DailyHistoryTabProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [hourlyMap, setHourlyMap] = useState<Record<string, HourlySnapshot[]>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  async function handleToggleExpand(row: DailySummary) {
    if (expandedId === row.id) {
      setExpandedId(null);
      return;
    }

    setExpandedId(row.id);
    const cacheKey = `${row.summary_date}__${row.location_key}`;
    if (hourlyMap[cacheKey]) {
      return;
    }

    setLoadingId(row.id);
    try {
      const res = await fetch(
        `/api/history/hourly?date=${encodeURIComponent(row.summary_date)}&location_key=${encodeURIComponent(row.location_key)}`
      );
      const json = (await res.json()) as { snapshots?: HourlySnapshot[] };
      setHourlyMap((prev) => ({
        ...prev,
        [cacheKey]: json.snapshots ?? [],
      }));
    } catch {
      setHourlyMap((prev) => ({
        ...prev,
        [cacheKey]: [],
      }));
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filter pemisah lokasi agar riwayat Rumah & Travel tidak tercampur */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Riwayat Harian Permanen
          </h2>
          <p className="text-xs text-slate-400">
            Diagregasi otomatis setiap jam 00.00 WIB. Klik baris tanggal untuk melihat rincian per jam.
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => onChangeScope('active')}
            className={`rounded-lg px-3 py-1.5 font-medium transition ${
              historyScope === 'active'
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Lokasi Aktif ({activeLocationKey === 'home' ? 'Rumah' : activeLocationLabel})
          </button>
          <button
            type="button"
            onClick={() => onChangeScope('all')}
            className={`rounded-lg px-3 py-1.5 font-medium transition ${
              historyScope === 'all'
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Semua Lokasi
          </button>
        </div>
      </div>

      {/* Siklus hari berjalan (belum diagregasi jam 00:00 WIB) */}
      {recentSnapshots.length > 0 ? (
        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/50 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              Siklus Per Jam Terakhir ({activeLocationLabel})
            </span>
            <span className="text-xs text-slate-400">
              {recentSnapshots.length} snapshot aktif
            </span>
          </div>
          <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
            {recentSnapshots.slice(0, 12).map((snap) => (
              <div
                key={snap.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <WeatherIcon status={snap.status} size="sm" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-100">
                        {snap.wib_date} · {String(snap.wib_hour).padStart(2, '0')}.00 WIB
                      </span>
                      <span className="text-slate-300">
                        {STATUS_LABELS_ID[snap.status]}
                      </span>
                      {snap.eta_window ? (
                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[11px] text-sky-300">
                          ETA {snap.eta_window}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-slate-400">{snap.summary_text}</p>
                  </div>
                </div>
                <div className="shrink-0 text-right text-slate-400">
                  <div>{snap.center_rain_mm} mm</div>
                  <div>{snap.wind_kmh} km/j</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Daftar daily_summary */}
      {dailySummaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
          <p className="text-sm font-medium text-slate-300">
            Belum ada ringkasan harian untuk filter lokasi ini.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Data `daily_summary` akan terisi otomatis setiap pukul 00:00 WIB dari agregasi 24 jam sebelumnya.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {dailySummaries.map((day) => {
            const isExpanded = expandedId === day.id;
            const isHome = day.location_key === 'home';
            const cacheKey = `${day.summary_date}__${day.location_key}`;
            const hourlyRows = hourlyMap[cacheKey] ?? [];

            return (
              <div
                key={day.id}
                className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 transition"
              >
                <button
                  type="button"
                  onClick={() => handleToggleExpand(day)}
                  className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-slate-800/40"
                >
                  <div className="flex items-start gap-3">
                    <WeatherIcon status={day.max_status} size="md" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-100">
                          {day.summary_date}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            isHome
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {isHome ? <Home size={11} /> : <Navigation size={11} />}
                          {day.location_label}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-slate-300">{day.summary_note}</p>

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Droplets size={12} className="text-sky-400" />
                          Total {day.total_rain_mm} mm (maks {day.max_rain_mm} mm)
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} className="text-cyan-400" />
                          {day.rain_hours_count} jam hujan
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Wind size={12} className="text-slate-400" />
                          Maks {day.max_wind_kmh} km/j
                        </span>
                        {day.dominant_origin_sector ? (
                          <span>
                            Arah: {SECTOR_LABELS_ID[day.dominant_origin_sector]}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-slate-400">
                    {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>
                </button>

                {isExpanded ? (
                  <div className="border-t border-slate-800/80 bg-slate-950/70 p-4">
                    <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Rincian Snapshot Per Jam ({day.summary_date})
                    </h4>

                    {loadingId === day.id ? (
                      <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
                        <Loader2 size={15} className="animate-spin text-sky-400" />
                        <span>Memuat hourly_snapshots...</span>
                      </div>
                    ) : hourlyRows.length === 0 ? (
                      <p className="py-2 text-xs text-slate-500">
                        Snapshot detail per jam untuk tanggal ini sudah dibersihkan otomatis oleh `cleanup_old_hourly_snapshots()` untuk menghemat kuota penyimpanan, namun ringkasan harian di atas tersimpan permanen.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {hourlyRows.map((h) => (
                          <div
                            key={h.id}
                            className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/70 bg-slate-900/60 p-2.5 text-xs"
                          >
                            <div className="flex items-start gap-2.5">
                              <WeatherIcon status={h.status} size="sm" />
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-slate-200">
                                    {String(h.wib_hour).padStart(2, '0')}.00 WIB
                                  </span>
                                  <span className="text-slate-300">
                                    {STATUS_LABELS_ID[h.status]}
                                  </span>
                                  {h.eta_window ? (
                                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[11px] text-sky-300">
                                      {h.eta_window}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-0.5 text-slate-400">{h.summary_text}</p>
                                {h.ai_advice ? (
                                  <p className="mt-1 rounded bg-indigo-500/10 px-2 py-1 text-[11px] text-indigo-300">
                                    Saran AI: {h.ai_advice}
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            <div className="shrink-0 text-right text-slate-400">
                              <div>{h.center_rain_mm} mm</div>
                              <div>{h.wind_kmh} km/j</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default DailyHistoryTab;
