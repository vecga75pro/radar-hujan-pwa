import React from 'react';
import {
  CloudDrizzle,
  CloudLightning,
  CloudRain,
  CloudRainWind,
  CloudSun,
  Waves,
} from 'lucide-react';
import { WeatherStatus } from '@/lib/types';

/**
 * Ubah `USE_CUSTOM_SVG_ASSETS = true` setelah Anda menaruh file aset SVG kustom di:
 * - public/weather/none.svg
 * - public/weather/drizzle.svg
 * - public/weather/light_rain.svg
 * - public/weather/heavy_rain.svg
 * - public/weather/very_heavy_rain.svg
 * - public/weather/storm.svg
 *
 * Tidak ada kode backend atau komponen lain yang perlu diubah.
 */
export const USE_CUSTOM_SVG_ASSETS = false;

interface WeatherIconProps {
  status: WeatherStatus;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  useCustomSvg?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<WeatherIconProps['size']>, { box: string; icon: number; emoji: string }> = {
  sm: { box: 'h-8 w-8 rounded-lg', icon: 18, emoji: 'text-xs' },
  md: { box: 'h-11 w-11 rounded-xl', icon: 22, emoji: 'text-sm' },
  lg: { box: 'h-14 w-14 rounded-2xl', icon: 28, emoji: 'text-base' },
  xl: { box: 'h-20 w-20 rounded-2xl', icon: 40, emoji: 'text-lg' },
};

const STATUS_VISUALS: Record<
  WeatherStatus,
  {
    label: string;
    emoji: string;
    bgClass: string;
    iconClass: string;
    Icon: React.ComponentType<{ size?: number; className?: string }>;
  }
> = {
  none: {
    label: 'Cerah / Berawan Aman',
    emoji: '⛅',
    bgClass: 'bg-emerald-500/15 border border-emerald-400/30',
    iconClass: 'text-emerald-300',
    Icon: CloudSun,
  },
  drizzle: {
    label: 'Gerimis',
    emoji: '🌦️',
    bgClass: 'bg-cyan-500/15 border border-cyan-400/30',
    iconClass: 'text-cyan-300',
    Icon: CloudDrizzle,
  },
  light_rain: {
    label: 'Hujan Ringan',
    emoji: '🌧️',
    bgClass: 'bg-sky-500/15 border border-sky-400/30',
    iconClass: 'text-sky-300',
    Icon: CloudRain,
  },
  heavy_rain: {
    label: 'Hujan Lebat',
    emoji: '⛈️',
    bgClass: 'bg-amber-500/15 border border-amber-400/35',
    iconClass: 'text-amber-300',
    Icon: CloudRainWind,
  },
  very_heavy_rain: {
    label: 'Hujan Sangat Lebat',
    emoji: '🌊',
    bgClass: 'bg-orange-500/20 border border-orange-400/40',
    iconClass: 'text-orange-300',
    Icon: Waves,
  },
  storm: {
    label: 'Badai Petir',
    emoji: '⚡',
    bgClass: 'bg-rose-500/20 border border-rose-400/45',
    iconClass: 'text-rose-300',
    Icon: CloudLightning,
  },
};

export function WeatherIcon({
  status,
  size = 'md',
  useCustomSvg = USE_CUSTOM_SVG_ASSETS,
  className = '',
}: WeatherIconProps) {
  const dim = SIZE_MAP[size];
  const visual = STATUS_VISUALS[status] ?? STATUS_VISUALS.none;

  if (useCustomSvg) {
    return (
      <div
        className={`relative inline-flex shrink-0 items-center justify-center ${dim.box} ${visual.bgClass} ${className}`}
        title={visual.label}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/weather/${status}.svg`}
          alt={visual.label}
          width={dim.icon}
          height={dim.icon}
          className="object-contain"
        />
      </div>
    );
  }

  const LucideComponent = visual.Icon;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${dim.box} ${visual.bgClass} ${className}`}
      title={`${visual.emoji} ${visual.label}`}
      aria-label={visual.label}
    >
      <LucideComponent size={dim.icon} className={visual.iconClass} />
      {size === 'lg' || size === 'xl' ? (
        <span
          className={`pointer-events-none absolute -bottom-1 -right-1 select-none leading-none ${dim.emoji}`}
          aria-hidden="true"
        >
          {visual.emoji}
        </span>
      ) : null}
    </div>
  );
}

export default WeatherIcon;
