const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface WibDateParts {
  wibDate: string; // YYYY-MM-DD
  wibHour: number; // 0..23
  wibMinute: number; // 0..59
  formattedClock: string; // HH.mm
}

/**
 * Mengonversi Date UTC ke komponen waktu WIB (UTC+7) secara deterministik
 * tanpa bergantung pada locale timezone server Vercel.
 */
export function getWibDateParts(date: Date = new Date()): WibDateParts {
  const wibEpoch = new Date(date.getTime() + WIB_OFFSET_MS);
  const year = wibEpoch.getUTCFullYear();
  const month = String(wibEpoch.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wibEpoch.getUTCDate()).padStart(2, '0');
  const hour = wibEpoch.getUTCHours();
  const minute = wibEpoch.getUTCMinutes();

  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');

  return {
    wibDate: `${year}-${month}-${day}`,
    wibHour: hour,
    wibMinute: minute,
    formattedClock: `${hh}.${mm}`,
  };
}

/**
 * Mengembalikan tanggal kemarin (YYYY-MM-DD) dalam zona waktu WIB,
 * dipakai saat agregasi jam 00:00 WIB ke tabel daily_summary.
 */
export function getYesterdayWibDate(date: Date = new Date()): string {
  const yesterday = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  return getWibDateParts(yesterday).wibDate;
}

/**
 * Menghasilkan rentang estimasi waktu kedatangan hujan format `xx.xx–xx.xx WIB`.
 */
export function formatEtaWindowWib(
  baseDate: Date,
  startOffsetMinutes: number,
  endOffsetMinutes: number
): string {
  const start = new Date(baseDate.getTime() + Math.max(0, Math.round(startOffsetMinutes)) * 60_000);
  const end = new Date(
    baseDate.getTime() + Math.max(startOffsetMinutes + 10, Math.round(endOffsetMinutes)) * 60_000
  );

  const startParts = getWibDateParts(start);
  const endParts = getWibDateParts(end);

  return `${startParts.formattedClock}–${endParts.formattedClock} WIB`;
}

/**
 * Mengecek apakah jam WIB saat ini berada di dalam rentang jam senyap.
 * Mendukung rentang lintas tengah malam (misal 22 s.d. 6) maupun hari yang sama (misal 13 s.d. 15).
 */
export function isWithinQuietHours(
  wibHour: number,
  quietStartHour: number,
  quietEndHour: number
): boolean {
  if (quietStartHour === quietEndHour) {
    return false;
  }
  if (quietStartHour < quietEndHour) {
    return wibHour >= quietStartHour && wibHour < quietEndHour;
  }
  // Lintas tengah malam, contoh 22:00 s.d. 06:00 WIB
  return wibHour >= quietStartHour || wibHour < quietEndHour;
}
