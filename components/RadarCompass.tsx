'use client';

import React from 'react';
import { COMPASS_DIRECTIONS, SECTOR_LABELS_ID } from '@/lib/geo';
import { OriginSector, PointWeatherObservation } from '@/lib/types';

interface RadarCompassProps {
  samples: PointWeatherObservation[];
  originSector: OriginSector | null;
  originDistKm: number;
  windDeg: number;
  windKmh: number;
}

function getRainDotStyle(mm: number): { fill: string; radius: number; pulse?: boolean } {
  if (mm >= 10) return { fill: '#fb7185', radius: 7.5, pulse: true }; // rose-400
  if (mm >= 5) return { fill: '#fbbf24', radius: 6.5, pulse: true }; // amber-400
  if (mm >= 1) return { fill: '#38bdf8', radius: 5.5 }; // sky-400
  if (mm >= 0.15) return { fill: '#22d3ee', radius: 4.5 }; // cyan-400
  return { fill: '#334155', radius: 3.5 }; // slate-700 (aman)
}

function polarToCartesian(cx: number, cy: number, r: number, bearingDeg: number) {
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

  const originDir = COMPASS_DIRECTIONS.find((d) => d.sector === originSector);
  const originPoint =
    originDir && originDistKm > 0
      ? polarToCartesian(
          cx,
          cy,
          originDistKm === 15 ? r15 : r30,
          originDir.bearingDeg
        )
      : null;

  const centerRain = centerSample
    ? Math.max(centerSample.precipitationMm, centerSample.nextHourPrecipitationMm * 0.7)
    : 0;
  const centerDot = getRainDotStyle(centerRain);

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Peta Vektor Radar 30 km
          </h3>
          <p className="text-xs text-slate-400">
            1 pusat + 16 titik sampel (cincin 15 km &amp; 30 km)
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
          aria-label="Visualisasi radar 8 arah mata angin radius 15 km dan 30 km"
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

          {/* 16 titik sampel cincin 15km & 30km */}
          {ringSamples.map((s) => {
            const radiusPx = s.distanceKm === 15 ? r15 : r30;
            const pos = polarToCartesian(cx, cy, radiusPx, s.bearingDeg);
            const effRain = Math.max(s.precipitationMm, s.nextHourPrecipitationMm * 0.7);
            const dot = getRainDotStyle(effRain);
            return (
              <g key={s.id}>
                <title>
                  {`${SECTOR_LABELS_ID[s.sector]} (${s.distanceKm} km): ${s.precipitationMm} mm/jam, angin ${s.windSpeedKmh} km/jam`}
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

          {/* Titik Pusat Terkunci */}
          <circle
            cx={cx}
            cy={cy}
            r={centerDot.radius + 3}
            fill={centerDot.fill}
            stroke="#f8fafc"
            strokeWidth="2"
          />
        </svg>

        {/* Legenda intensitas */}
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-300 sm:mt-0 sm:grid-cols-1">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-slate-700" />
            <span>Aman (&lt; 0.15 mm)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-cyan-400" />
            <span>Gerimis (0.15–1 mm)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-400" />
            <span>Hujan Ringan (1–5 mm)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />
            <span>Hujan Lebat (5–10 mm)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-400" />
            <span>Sangat Lebat / Badai</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default RadarCompass;
