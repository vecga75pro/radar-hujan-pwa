import React from 'react';
import { WeatherStatus } from '@/lib/types';

export type WeatherGlyphStatus =
  | WeatherStatus
  | 'cloudy'
  | 'moderate_rain'
  | 'thunderstorm';

interface WeatherGlyphProps {
  status: WeatherGlyphStatus;
  size?: number;
  className?: string;
}

/**
 * Komponen slot ikon cuaca terpusat bergaya SVG sederhana ala iOS.
 * Setiap `case` berdiri sendiri sehingga mudah diganti satu per satu
 * dengan aset SVG kustom (misal `<img src="/weather/..." />`) tanpa mengubah komponen lain.
 */
export function WeatherGlyph({
  status,
  size = 36,
  className = '',
}: WeatherGlyphProps) {
  const baseProps = {
    width: size,
    height: size,
    viewBox: '0 0 40 40',
    fill: 'none',
    className: `shrink-0 ${className}`,
    role: 'img' as const,
  };

  switch (status) {
    // SLOT: Aman / Cerah Berawan (`none` / `cloudy`)
    // Ganti SVG di bawah dengan aset kustom jika diperlukan.
    case 'none':
    case 'cloudy':
      return (
        <svg {...baseProps} aria-label="Berawan / Aman">
          <path
            d="M12.5 27.5H27.2C30.4 27.5 33 25 33 21.8C33 18.8 30.8 16.4 27.9 16.1C26.9 12.1 23.3 9.2 19 9.2C14 9.2 9.9 13.3 9.9 18.3C9.9 18.7 9.9 19 10 19.4C8.2 20.3 7 22.1 7 24.2C7 26 8.5 27.5 10.3 27.5H12.5Z"
            stroke="var(--ios-secondary)"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="26.5"
            cy="12.5"
            r="3.2"
            stroke="var(--ios-orange)"
            strokeWidth="1.8"
          />
        </svg>
      );

    // SLOT: Gerimis (`drizzle`)
    // Ganti SVG di bawah dengan aset kustom jika diperlukan.
    case 'drizzle':
      return (
        <svg {...baseProps} aria-label="Gerimis">
          <path
            d="M12.5 23.5H27.2C30.4 23.5 33 21 33 17.8C33 14.8 30.8 12.4 27.9 12.1C26.9 8.1 23.3 5.2 19 5.2C14 5.2 9.9 9.3 9.9 14.3C9.9 14.7 9.9 15 10 15.4C8.2 16.3 7 18.1 7 20.2C7 22 8.5 23.5 10.3 23.5H12.5Z"
            stroke="var(--ios-secondary)"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14.5" cy="28.5" r="1.4" fill="var(--ios-blue)" />
          <circle cx="20.5" cy="31" r="1.4" fill="var(--ios-blue)" />
          <circle cx="26" cy="28.5" r="1.4" fill="var(--ios-blue)" />
        </svg>
      );

    // SLOT: Hujan Ringan (`light_rain`)
    // Ganti SVG di bawah dengan aset kustom jika diperlukan.
    case 'light_rain':
      return (
        <svg {...baseProps} aria-label="Hujan Ringan">
          <path
            d="M12.5 23.5H27.2C30.4 23.5 33 21 33 17.8C33 14.8 30.8 12.4 27.9 12.1C26.9 8.1 23.3 5.2 19 5.2C14 5.2 9.9 9.3 9.9 14.3C9.9 14.7 9.9 15 10 15.4C8.2 16.3 7 18.1 7 20.2C7 22 8.5 23.5 10.3 23.5H12.5Z"
            stroke="var(--ios-secondary)"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15 27.5L13.6 32M21 27.5L19.6 32M27 27.5L25.6 32"
            stroke="var(--ios-blue)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );

    // SLOT: Hujan Sedang (`moderate_rain`)
    // Ganti SVG di bawah dengan aset kustom jika diperlukan.
    case 'moderate_rain':
      return (
        <svg {...baseProps} aria-label="Hujan Sedang">
          <path
            d="M12.5 23H27.2C30.4 23 33 20.5 33 17.3C33 14.3 30.8 11.9 27.9 11.6C26.9 7.6 23.3 4.7 19 4.7C14 4.7 9.9 8.8 9.9 13.8C9.9 14.2 9.9 14.5 10 14.9C8.2 15.8 7 17.6 7 19.7C7 21.5 8.5 23 10.3 23H12.5Z"
            stroke="var(--ios-label)"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M13 26.8L11.2 33M18.8 26.8L17 33M24.6 26.8L22.8 33M29.4 26.8L28 31.6"
            stroke="var(--ios-blue)"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );

    // SLOT: Hujan Lebat / Sangat Lebat (`heavy_rain` / `very_heavy_rain`)
    // Ganti SVG di bawah dengan aset kustom jika diperlukan.
    case 'heavy_rain':
    case 'very_heavy_rain':
      return (
        <svg {...baseProps} aria-label="Hujan Lebat">
          <path
            d="M12.5 22.5H27.2C30.4 22.5 33 20 33 16.8C33 13.8 30.8 11.4 27.9 11.1C26.9 7.1 23.3 4.2 19 4.2C14 4.2 9.9 8.3 9.9 13.3C9.9 13.7 9.9 14 10 14.4C8.2 15.3 7 17.1 7 19.2C7 21 8.5 22.5 10.3 22.5H12.5Z"
            stroke="var(--ios-label)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 26.2L10.3 33.8M18 26.2L15.8 33.8M23.5 26.2L21.3 33.8M29 26.2L26.8 33.8"
            stroke="var(--ios-orange)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );

    // SLOT: Badai Petir (`storm` / `thunderstorm`)
    // Ganti SVG di bawah dengan aset kustom jika diperlukan.
    case 'storm':
    case 'thunderstorm':
      return (
        <svg {...baseProps} aria-label="Badai Petir">
          <path
            d="M12.5 22H27.2C30.4 22 33 19.5 33 16.3C33 13.3 30.8 10.9 27.9 10.6C26.9 6.6 23.3 3.7 19 3.7C14 3.7 9.9 7.8 9.9 12.8C9.9 13.2 9.9 13.5 10 13.9C8.2 14.8 7 16.6 7 18.7C7 20.5 8.5 22 10.3 22H12.5Z"
            stroke="var(--ios-label)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21 23.2L16.8 29.8H20.4L18.8 35.8L24.2 28.4H20.6L21 23.2Z"
            fill="var(--ios-red)"
          />
          <path
            d="M12 26.5L10.4 31.8M28.2 26.5L26.6 31.8"
            stroke="var(--ios-blue)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );

    default:
      return (
        <svg {...baseProps} aria-label="Cuaca">
          <circle cx="20" cy="20" r="10" stroke="var(--ios-secondary)" strokeWidth="2" />
        </svg>
      );
  }
}

export default WeatherGlyph;
