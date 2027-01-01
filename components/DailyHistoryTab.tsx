'use client';

import React, { useMemo } from 'react';
import { SECTOR_LABELS_ID } from '@/lib/geo';
import {
  buildPreviousCronComparisonText,
  formatActualClockWib,
  groupHourlySnapshotsByHour,
} from '@/lib/snapshot-utils';
import { DailySummary, HourlySnapshot } from '@/lib/types';
import { STATUS_LABELS_ID } from '@/lib/weather-engine';
import WeatherGlyph from './WeatherGlyph';

interface DailyHistoryTabProps {
  dailySummaries: DailySummary[];
  recentSnapshots: HourlySnapshot[];
  activeLocationKey: string;
  activeLocationLabel: string;
  historyScope: 'active' | 'all';
  onChangeScope: (scope: 'active' | 'all') => void;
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
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
      style={{
        color: 'var(--ios-green)',
        backgroundColor: 'var(--ios-tint-green-bg)',
      }}
    >
      Cron
    </span>
  );
}

export function DailyHistoryTab({
  dailySummaries,
  recentSnapshots,
  activeLocationKey,
  activeLocationLabel,
  historyScope,
  onChangeScope,
}: DailyHistoryTabProps) {
  const hourGroups = useMemo(
    () => groupHourlySnapshotsByHour(recentSnapshots, STATUS_LABELS_ID),
    [recentSnapshots]
  );

  const comparisonText = useMemo(
    () => buildPreviousCronComparisonText(recentSnapshots),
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
            Seluruh catatan otomatis (Cron), cek manual, dan kunci lokasi ditampilkan berurutan dari terbaru ke terlama.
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

      {/* Kesimpulan Umum & Grup Jam Berurutan (tanpa accordion / tanpa tombol expand) */}
      {hourGroups.length > 0 ? (
        <div className="space-y-3">
          {comparisonText ? (
            <section className="ios-card px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ios-secondary)]">
                Ringkasan Tren Terakhir
              </p>
              <p className="ios-tabular mt-0.5 text-[13px] font-medium text-[var(--ios-label)]">
                {comparisonText}
              </p>
            </section>
          ) : null}

          {hourGroups.map((group) => (
            <section key={group.key} className="ios-card overflow-hidden">
              {/* Header & Kesimpulan Periode Jam */}
              <div className="border-b ios-divider bg-[var(--ios-elevated)] px-4 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="ios-tabular text-[13px] font-semibold text-[var(--ios-label)]">
                    {group.wib_date} · {String(group.wib_hour).padStart(2, '0')}.00 WIB
                  </span>
                </div>
                <p className="ios-tabular mt-0.5 text-[12px] text-[var(--ios-secondary)]">
                  {group.summaryLine}
                </p>
              </div>

              {/* Seluruh item snapshot di dalam jam tersebut (terbaru -> terlama) */}
              <div className="divide-y ios-divider">
                {group.items.map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-start justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="pt-0.5">
                        <WeatherGlyph status={snap.status} size={24} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {renderSourceBadge(snap.snapshot_source)}
                          <span className="ios-tabular text-[13px] font-semibold text-[var(--ios-label)]">
                            {formatActualClockWib(snap.checked_at)}
                          </span>
                          <span className="text-[12px] text-[var(--ios-secondary)]">
                            {STATUS_LABELS_ID[snap.status]}
                          </span>
                          {snap.eta_window ? (
                            <span
                              className="ios-tabular rounded-full px-2 py-0.5 text-[10px] font-medium"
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
                        {Number(snap.center_rain_mm ?? 0).toFixed(2)} mm
                      </div>
                      <div className="text-[var(--ios-secondary)]">
                        {snap.wind_kmh} km/j
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}

      {/* Daftar daily_summary (Rekap Permanen Harian) */}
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
          <div className="border-b ios-divider px-4 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ios-secondary)]">
              Rekap Harian Permanen
            </span>
          </div>
          {dailySummaries.map((day) => {
            const isHome = day.location_key === 'home';
            return (
              <div
                key={day.id}
                className="flex items-start gap-3 px-4 py-3.5"
              >
                <div className="pt-0.5">
                  <WeatherGlyph status={day.max_status} size={28} />
                </div>
                <div className="min-w-0 flex-1">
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
            );
          })}
        </section>
      )}
    </div>
  );
}

export default DailyHistoryTab;
