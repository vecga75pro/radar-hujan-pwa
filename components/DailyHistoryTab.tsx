'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { SECTOR_LABELS_ID } from '@/lib/geo';
import { dedupeHourlySnapshotsByHour } from '@/lib/snapshot-utils';
import { getWibDateParts } from '@/lib/time-wib';
import { DailySummary, HourlySnapshot } from '@/lib/types';
import { STATUS_LABELS_ID } from '@/lib/weather-engine';
import WeatherGlyph from './WeatherGlyph';

function formatActualCheckedTimeWib(checkedAt: string): string {
  const d = new Date(checkedAt);
  if (Number.isNaN(d.getTime())) return '-';
  return `${getWibDateParts(d).formattedClock} WIB`;
}

function renderSourceBadge(source?: HourlySnapshot['snapshot_source']) {
  if (source === 'manual_check_now') {
    return (
      <span
        className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
        style={{
          color: 'var(--ios-orange)',
          backgroundColor: 'var(--ios-tint-orange-bg)',
        }}
      >
        Manual
      </span>
    );
  }
  if (source === 'location_lock') {
    return (
      <span
        className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
        style={{
          color: 'var(--ios-blue)',
          backgroundColor: 'var(--ios-tint-blue-bg)',
        }}
      >
        Kunci Lokasi
      </span>
    );
  }
  return null;
}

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

  const dedupedRecent = React.useMemo(
    () => dedupeHourlySnapshotsByHour(recentSnapshots, 'desc'),
    [recentSnapshots]
  );

  return (
    <div className="space-y-4">
      {/* Header & Segmented Control Filter Lokasi */}
      <section className="ios-card overflow-hidden">
        <div className="px-4 py-3.5">
          <h2 className="text-[15px] font-semibold tracking-tight text-[var(--ios-label)]">
            Riwayat Harian Permanen
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--ios-secondary)]">
            Direkap otomatis setiap jam 00.00 WIB. Ketuk baris tanggal untuk rincian per jam.
          </p>

          {/* Segmented Control iOS */}
          <div
            className="mt-3 grid grid-cols-2 rounded-[10px] p-[2px]"
            style={{ backgroundColor: 'var(--ios-segment-bg)' }}
          >
            <button
              type="button"
              onClick={() => onChangeScope('active')}
              className="truncate rounded-[8px] px-2 py-1.5 text-[12px] font-semibold transition"
              style={
                historyScope === 'active'
                  ? {
                      backgroundColor: 'var(--ios-segment-active)',
                      color: 'var(--ios-label)',
                      boxShadow: 'var(--ios-segment-shadow)',
                    }
                  : { color: 'var(--ios-secondary)' }
              }
            >
              Lokasi Aktif ({activeLocationKey === 'home' ? 'Rumah' : activeLocationLabel})
            </button>
            <button
              type="button"
              onClick={() => onChangeScope('all')}
              className="truncate rounded-[8px] px-2 py-1.5 text-[12px] font-semibold transition"
              style={
                historyScope === 'all'
                  ? {
                      backgroundColor: 'var(--ios-segment-active)',
                      color: 'var(--ios-label)',
                      boxShadow: 'var(--ios-segment-shadow)',
                    }
                  : { color: 'var(--ios-secondary)' }
              }
            >
              Semua Lokasi
            </button>
          </div>
        </div>
      </section>

      {/* Siklus Per Jam Terakhir (Inset Grouped, hairline divider tanpa kotak bertumpuk) */}
      {dedupedRecent.snapshots.length > 0 ? (
        <section className="ios-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b ios-divider px-4 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ios-secondary)]">
              Siklus Per Jam Terakhir ({activeLocationLabel})
            </span>
            <span className="ios-tabular text-[11px] font-medium text-[var(--ios-secondary)]">
              {dedupedRecent.snapshots.length} jam unik
              {dedupedRecent.conflictCount > 0
                ? ` · ${dedupedRecent.conflictCount} selisih`
                : ''}
            </span>
          </div>

          <div className="max-h-80 divide-y ios-divider overflow-y-auto">
            {dedupedRecent.snapshots.slice(0, 12).map((snap) => (
              <div
                key={snap.id}
                className="flex items-start justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="pt-0.5">
                    <WeatherGlyph status={snap.status} size={26} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="ios-tabular text-[13px] font-semibold text-[var(--ios-label)]">
                        {snap.wib_date} · {String(snap.wib_hour).padStart(2, '0')}.00 WIB
                      </span>
                      <span className="ios-tabular text-[11px] text-[var(--ios-secondary)]">
                        (diambil {formatActualCheckedTimeWib(snap.checked_at)})
                      </span>
                      {renderSourceBadge(snap.snapshot_source)}
                      {snap.same_hour_conflict ? (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{
                            color: 'var(--ios-red)',
                            backgroundColor: 'var(--ios-tint-red-bg)',
                          }}
                        >
                          Selisih {snap.same_hour_count}x
                        </span>
                      ) : null}
                      <span className="text-[12px] text-[var(--ios-secondary)]">
                        {STATUS_LABELS_ID[snap.status]}
                      </span>
                      {snap.eta_window ? (
                        <span
                          className="ios-tabular rounded-full px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            color: 'var(--ios-blue)',
                            backgroundColor: 'var(--ios-tint-blue-bg)',
                          }}
                        >
                          ETA {snap.eta_window}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--ios-secondary)]">
                      {snap.summary_text}
                    </p>
                  </div>
                </div>

                <div className="ios-tabular shrink-0 text-right text-[12px]">
                  <div className="font-medium text-[var(--ios-label)]">
                    {snap.center_rain_mm} mm
                  </div>
                  <div className="text-[var(--ios-secondary)]">
                    {snap.wind_kmh} km/j
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Daftar daily_summary */}
      {dailySummaries.length === 0 ? (
        <section className="ios-card px-4 py-8 text-center">
          <p className="text-[14px] font-semibold text-[var(--ios-label)]">
            Belum ada ringkasan harian untuk filter lokasi ini.
          </p>
          <p className="mt-1 text-[12px] text-[var(--ios-secondary)]">
            Ringkasan harian akan terisi otomatis setiap pukul 00.00 WIB dari rekap 24 jam sebelumnya.
          </p>
        </section>
      ) : (
        <section className="ios-card divide-y ios-divider overflow-hidden">
          {dailySummaries.map((day) => {
            const isExpanded = expandedId === day.id;
            const isHome = day.location_key === 'home';
            const cacheKey = `${day.summary_date}__${day.location_key}`;
            const hourlyRows = hourlyMap[cacheKey] ?? [];

            return (
              <div key={day.id}>
                <button
                  type="button"
                  onClick={() => handleToggleExpand(day)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition active:opacity-70"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="pt-0.5">
                      <WeatherGlyph status={day.max_status} size={30} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="ios-tabular text-[14px] font-semibold text-[var(--ios-label)]">
                          {day.summary_date}
                        </span>
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={
                            isHome
                              ? {
                                  color: 'var(--ios-green)',
                                  backgroundColor: 'var(--ios-tint-green-bg)',
                                }
                              : {
                                  color: 'var(--ios-orange)',
                                  backgroundColor: 'var(--ios-tint-orange-bg)',
                                }
                          }
                        >
                          {day.location_label}
                        </span>
                      </div>

                      <p className="mt-1 text-[12px] leading-relaxed text-[var(--ios-label)]">
                        {day.summary_note}
                      </p>

                      <p className="ios-tabular mt-1 text-[11px] text-[var(--ios-secondary)]">
                        Total {day.total_rain_mm} mm (maks {day.max_rain_mm} mm) ·{' '}
                        {day.rain_hours_count} jam hujan · Angin maks {day.max_wind_kmh} km/j
                        {day.dominant_origin_sector
                          ? ` · Arah ${SECTOR_LABELS_ID[day.dominant_origin_sector]}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 pt-1 text-[var(--ios-tertiary)]">
                    {isExpanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  </div>
                </button>

                {isExpanded ? (
                  <div className="border-t ios-divider bg-[var(--ios-elevated)]">
                    <div className="px-4 py-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ios-secondary)]">
                        Rincian Per Jam ({day.summary_date})
                      </span>
                    </div>

                    {loadingId === day.id ? (
                      <div className="flex items-center gap-2 px-4 pb-4 text-[12px] text-[var(--ios-secondary)]">
                        <Loader2
                          size={14}
                          className="animate-spin"
                          style={{ color: 'var(--ios-blue)' }}
                        />
                        <span>Memuat rincian per jam...</span>
                      </div>
                    ) : hourlyRows.length === 0 ? (
                      <p className="px-4 pb-4 text-[12px] text-[var(--ios-secondary)]">
                        Snapshot detail per jam untuk tanggal ini sudah dibersihkan otomatis untuk menghemat ruang penyimpanan; ringkasan harian di atas tetap tersimpan permanen.
                      </p>
                    ) : (
                      <div className="divide-y ios-divider border-t">
                        {hourlyRows.map((h) => (
                          <div
                            key={h.id}
                            className="flex items-start justify-between gap-3 px-4 py-2.5 text-[12px]"
                          >
                            <div className="flex min-w-0 items-start gap-2.5">
                              <div className="pt-0.5">
                                <WeatherGlyph status={h.status} size={22} />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="ios-tabular font-semibold text-[var(--ios-label)]">
                                    {String(h.wib_hour).padStart(2, '0')}.00 WIB
                                  </span>
                                  <span className="ios-tabular text-[11px] text-[var(--ios-secondary)]">
                                    (diambil {formatActualCheckedTimeWib(h.checked_at)})
                                  </span>
                                  {renderSourceBadge(h.snapshot_source)}
                                  {h.same_hour_conflict ? (
                                    <span
                                      className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                                      style={{
                                        color: 'var(--ios-red)',
                                        backgroundColor: 'var(--ios-tint-red-bg)',
                                      }}
                                    >
                                      Selisih {h.same_hour_count}x
                                    </span>
                                  ) : null}
                                  <span className="text-[var(--ios-secondary)]">
                                    {STATUS_LABELS_ID[h.status]}
                                  </span>
                                  {h.eta_window ? (
                                    <span
                                      className="ios-tabular rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                                      style={{
                                        color: 'var(--ios-blue)',
                                        backgroundColor: 'var(--ios-tint-blue-bg)',
                                      }}
                                    >
                                      {h.eta_window}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-0.5 leading-relaxed text-[var(--ios-secondary)]">
                                  {h.summary_text}
                                </p>
                              </div>
                            </div>

                            <div className="ios-tabular shrink-0 text-right">
                              <div className="font-medium text-[var(--ios-label)]">
                                {h.center_rain_mm} mm
                              </div>
                              <div className="text-[var(--ios-secondary)]">
                                {h.wind_kmh} km/j
                              </div>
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
        </section>
      )}
    </div>
  );
}

export default DailyHistoryTab;
