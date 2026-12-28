'use client';

import React from 'react';
import {
  COMPASS_DIRECTIONS,
  formatSectorRingKey,
  getCanonicalBearingDeg,
  SECTOR_LABELS_ID,
} from '@/lib/geo';
import {
  OriginSector,
  PointWeatherObservation,
  RainIntensityBucket,
} from '@/lib/types';
import { resolveSampleRainBucket } from '@/lib/weather-engine';

interface RadarCompassProps {
  samples: PointWeatherObservation[];
  originSector: OriginSector | null;
  originDistKm: number;
  windDeg: number;
  windKmh: number;
}

const IOS_BUCKET_VISUAL: Record<
  RainIntensityBucket,
  { color: string; radius: number; label: string }
> = {
  none: { color: 'var(--ios-node-none)', radius: 3.25, label: 'Aman (< 0.15 mm)' },
  drizzle: { color: 'var(--ios-green)', radius: 4.5, label: 'Gerimis (0.15–1 mm)' },
  light: { color: 'var(--ios-blue)', radius: 5.5, label: 'Hujan Ringan (1–5 mm)' },
  heavy: { color: 'var(--ios-orange)', radius: 6.5, label: 'Hujan Lebat (5–10 mm)' },
  extreme: { color: 'var(--ios-red)', radius: 7.5, label: 'Sangat Lebat / Badai' },
};

function polarToCartesian(cx: number, cy: number, r: number, bearingDeg: number) {
  // Konvensi bearing geografis searah jarum jam dari Utara (0°=N atas, 90°=E kanan, 180°=S bawah, 270°=W kiri)
  const rad = ((bearingDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function RadarCompass({
  samples,
  originSector,
  originDistKm,
  windDeg,
  windKmh,
}: RadarCompassProps) {
  const cx = 140;
  const cy = 140;
  const r15 = 54;
  const r30 = 104;

  const centerSample = samples.find((s) => s.sector === 'CENTER');
  const ringSamples = samples.filter((s) => s.sector !== 'CENTER');

  // Bearing kanonis dari sektor ancaman agar tidak pernah terotasi/terbalik
  const originPoint =
    originSector && originSector !== 'CENTER' && originDistKm > 0
      ? polarToCartesian(
          cx,
          cy,
          originDistKm === 15 ? r15 : r30,
          getCanonicalBearingDeg(originSector)
        )
      : null;

  const centerBucket = centerSample
    ? resolveSampleRainBucket(centerSample)
    : { effectiveRainMm: 0, rainBucket: 'none' as const };
  const centerVisual = IOS_BUCKET_VISUAL[centerBucket.rainBucket];

  return (
    <section className="ios-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b ios-divider px-4 py-3">
        <div>
          <h3 className="text-[15px] font-semibold tracking-tight text-[var(--ios-label)]">
            Peta Vektor Radar 30 km
          </h3>
          <p className="text-[12px] text-[var(--ios-secondary)]">
            Estimasi grid 17 titik Open-Meteo (bukan citra CMAX radar Juanda)
          </p>
        </div>
        <span className="ios-tabular rounded-full bg-[var(--ios-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--ios-secondary)]">
          Angin {windKmh} km/j · {windDeg}°
        </span>
      </div>

      <div className="flex flex-col items-center px-4 py-4 sm:flex-row sm:justify-around">
        <svg
          viewBox="0 0 280 280"
          className="h-60 w-60 shrink-0 select-none"
          role="img"
          aria-label="Estimasi grid 17 titik 8 arah mata angin radius 15 km dan 30 km"
        >
          {/* Sumbu kompas tipis presisi */}
          {COMPASS_DIRECTIONS.map((dir) => {
            const outer = polarToCartesian(cx, cy, r30 + 4, dir.bearingDeg);
            return (
              <line
                key={dir.sector}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="var(--ios-radar-axis)"
                strokeWidth="0.75"
              />
            );
          })}

          {/* Cincin 30 km & 15 km */}
          <circle
            cx={cx}
            cy={cy}
            r={r30}
            fill="none"
            stroke="var(--ios-radar-ring)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle
            cx={cx}
            cy={cy}
            r={r15}
            fill="none"
            stroke="var(--ios-radar-ring)"
            strokeWidth="1"
          />

          {/* Label jarak cincin */}
          <text
            x={cx + 5}
            y={cy - r15 + 11}
            fill="var(--ios-secondary)"
            fontSize="9"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            15 km
          </text>
          <text
            x={cx + 5}
            y={cy - r30 + 11}
            fill="var(--ios-secondary)"
            fontSize="9"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            30 km
          </text>

          {/* Label 8 arah mata angin */}
          {COMPASS_DIRECTIONS.map((dir) => {
            const labelPos = polarToCartesian(cx, cy, r30 + 18, dir.bearingDeg);
            const isCardinal =
              dir.sector === 'N' ||
              dir.sector === 'E' ||
              dir.sector === 'S' ||
              dir.sector === 'W';
            const isThreatSector = originSector === dir.sector;
            return (
              <text
                key={`lbl_${dir.sector}`}
                x={labelPos.x}
                y={labelPos.y + 3.5}
                textAnchor="middle"
                fontSize={isCardinal ? '10.5' : '9'}
                fontWeight={isThreatSector || isCardinal ? '600' : '400'}
                fill={
                  isThreatSector
                    ? 'var(--ios-blue)'
                    : isCardinal
                      ? 'var(--ios-label)'
                      : 'var(--ios-secondary)'
                }
              >
                {dir.sector}
              </text>
            );
          })}

          {/* Garis vektor ancaman hujan menuju pusat (polos tanpa glow) */}
          {originPoint ? (
            <g>
              <line
                x1={originPoint.x}
                y1={originPoint.y}
                x2={cx}
                y2={cy}
                stroke="var(--ios-blue)"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
              <circle
                cx={originPoint.x}
                cy={originPoint.y}
                r="10"
                fill="none"
                stroke="var(--ios-blue)"
                strokeWidth="1.25"
              />
            </g>
          ) : null}

          {/* 16 titik sampel — single source of truth dari resolveSampleRainBucket */}
          {ringSamples.map((s) => {
            const radiusPx = s.distanceKm === 15 ? r15 : r30;
            const canonicalBearing = getCanonicalBearingDeg(s.sector);
            const ringKey = formatSectorRingKey(s.sector, s.distanceKm);
            const pos = polarToCartesian(cx, cy, radiusPx, canonicalBearing);
            const { effectiveRainMm, rainBucket } = resolveSampleRainBucket(s);
            const visual = IOS_BUCKET_VISUAL[rainBucket];
            return (
              <g key={ringKey}>
                <title>
                  {`[${ringKey}] ${SECTOR_LABELS_ID[s.sector]} (${s.distanceKm} km, ${canonicalBearing}°): aktual ${s.precipitationMm} mm/jam, efektif ${effectiveRainMm} mm/jam, angin ${s.windSpeedKmh} km/jam`}
                </title>
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={visual.radius}
                  fill={visual.color}
                  stroke="var(--ios-surface)"
                  strokeWidth="1.5"
                />
              </g>
            );
          })}

          {/* Titik Pusat Terkunci (CENTER_0) */}
          <g>
            <title>
              {`[CENTER_0] Titik Lokasi Terkunci: aktual ${centerSample?.precipitationMm ?? 0} mm/jam, efektif ${centerBucket.effectiveRainMm} mm/jam`}
            </title>
            <circle
              cx={cx}
              cy={cy}
              r={centerVisual.radius + 2.5}
              fill={centerVisual.color}
              stroke="var(--ios-label)"
              strokeWidth="1.75"
            />
          </g>
        </svg>

        {/* Legenda intensitas — palet fungsional iOS */}
        <div className="ios-tabular mt-3 grid grid-cols-2 gap-x-5 gap-y-2 text-[12px] text-[var(--ios-secondary)] sm:mt-0 sm:grid-cols-1">
          {(['none', 'drizzle', 'light', 'heavy', 'extreme'] as const).map(
            (bucket) => (
              <div key={bucket} className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: IOS_BUCKET_VISUAL[bucket].color }}
                />
                <span>{IOS_BUCKET_VISUAL[bucket].label}</span>
              </div>
            )
          )}
        </div>
      </div>
    </section>
  );
}

export default RadarCompass;
