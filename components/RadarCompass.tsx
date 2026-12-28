'use client';

import React from 'react';
import {
  COMPASS_DIRECTIONS,
  formatSectorRingKey,
  getCanonicalBearingDeg,
  SECTOR_LABELS_ID,
} from '@/lib/geo';
import { OriginSector, PointWeatherObservation } from '@/lib/types';
import { RAIN_BUCKET_STYLE, resolveSampleRainBucket } from '@/lib/weather-engine';

interface RadarCompassProps {
  samples: PointWeatherObservation[];
  originSector: OriginSector | null;
  originDistKm: number;
  windDeg: number;
  windKmh: number;
}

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

  // Gunakan bearing kanonis dari sektor yang cocok (menjamin node & garis ancaman tidak terotasi/terbalik)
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
  const centerDot = RAIN_BUCKET_STYLE[centerBucket.rainBucket];

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Peta Vektor Radar 30 km
          </h3>
          <p className="text-xs text-slate-400">
            Estimasi grid 17 titik Open-Meteo (bukan citra CMAX radar Juanda)
          </p>
        </div>
        <div className="rounded-lg bg-slate-800/90 px-2.5 py-1 text-xs text-slate-300">
          Angin {windKmh} km/j ({windDeg}°)
        </div>
      </div>

      <div className="flex flex-col items-center sm:flex-row sm:justify-around">
        <svg
          viewBox="0 0 280 280"
          className="h-64 w-64 shrink-0 select-none"
          role="img"
          aria-label="Estimasi grid 17 titik 8 arah mata angin radius 15 km dan 30 km"
        >
          {/* Garis silang kompas */}
          {COMPASS_DIRECTIONS.map((dir) => {
            const outer = polarToCartesian(cx, cy, r30 + 6, dir.bearingDeg);
            return (
              <line
                key={dir.sector}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="#1e293b"
                strokeWidth="1"
              />
            );
          })}

          {/* Cincin 30 km & 15 km */}
          <circle
            cx={cx}
            cy={cy}
            r={r30}
            fill="none"
            stroke="#334155"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <circle
            cx={cx}
            cy={cy}
            r={r15}
            fill="none"
            stroke="#334155"
            strokeWidth="1.25"
          />

          {/* Label jarak cincin */}
          <text x={cx + 4} y={cy - r15 + 11} fill="#64748b" fontSize="9">
            15 km
          </text>
          <text x={cx + 4} y={cy - r30 + 11} fill="#64748b" fontSize="9">
            30 km
          </text>

          {/* Label 8 arah mata angin */}
          {COMPASS_DIRECTIONS.map((dir) => {
            const labelPos = polarToCartesian(cx, cy, r30 + 20, dir.bearingDeg);
            const isThreatSector = originSector === dir.sector;
            return (
              <text
                key={`lbl_${dir.sector}`}
                x={labelPos.x}
                y={labelPos.y + 3}
                textAnchor="middle"
                fontSize="10"
                fontWeight={isThreatSector ? '700' : '500'}
                fill={isThreatSector ? '#38bdf8' : '#94a3b8'}
              >
                {dir.sector}
              </text>
            );
          })}

          {/* Garis vektor ancaman hujan menuju pusat */}
          {originPoint ? (
            <g>
              <line
                x1={originPoint.x}
                y1={originPoint.y}
                x2={cx}
                y2={cy}
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeDasharray="5 3"
              />
              <circle
                cx={originPoint.x}
                cy={originPoint.y}
                r="11"
                fill="none"
                stroke="#38bdf8"
                strokeOpacity="0.6"
                strokeWidth="1.5"
              />
            </g>
          ) : null}

          {/* 16 titik sampel cincin 15km & 30km — menggunakan bucket & bearing kanonis tunggal */}
          {ringSamples.map((s) => {
            const radiusPx = s.distanceKm === 15 ? r15 : r30;
            const canonicalBearing = getCanonicalBearingDeg(s.sector);
            const ringKey = formatSectorRingKey(s.sector, s.distanceKm);
            const pos = polarToCartesian(cx, cy, radiusPx, canonicalBearing);
            const { effectiveRainMm, rainBucket } = resolveSampleRainBucket(s);
            const dot = RAIN_BUCKET_STYLE[rainBucket];
            return (
              <g key={ringKey}>
                <title>
                  {`[${ringKey}] ${SECTOR_LABELS_ID[s.sector]} (${s.distanceKm} km, ${canonicalBearing}°): aktual ${s.precipitationMm} mm/jam, efektif ${effectiveRainMm} mm/jam, angin ${s.windSpeedKmh} km/jam`}
                </title>
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={dot.radius}
                  fill={dot.fill}
                  stroke="#0f172a"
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
              r={centerDot.radius + 3}
              fill={centerDot.fill}
              stroke="#f8fafc"
              strokeWidth="2"
            />
          </g>
        </svg>

        {/* Legenda intensitas — langsung dari RAIN_BUCKET_STYLE */}
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-300 sm:mt-0 sm:grid-cols-1">
          {(['none', 'drizzle', 'light', 'heavy', 'extreme'] as const).map((bucket) => (
            <div key={bucket} className="flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: RAIN_BUCKET_STYLE[bucket].fill }}
              />
              <span>{RAIN_BUCKET_STYLE[bucket].label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default RadarCompass;
