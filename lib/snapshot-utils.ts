import { getWibDateParts } from './time-wib';
import { HourlySnapshot, SnapshotSource } from './types';

export function extractSnapshotSource(
  snapshot: Pick<HourlySnapshot, 'sector_samples' | 'snapshot_source'>
): SnapshotSource {
  if (snapshot.snapshot_source) {
    return snapshot.snapshot_source;
  }
  const center = Array.isArray(snapshot.sector_samples)
    ? snapshot.sector_samples.find((s) => s.sector === 'CENTER') ?? snapshot.sector_samples[0]
    : undefined;
  return center?.snapshotSource ?? 'cron';
}

export interface DeduplicatedSnapshotResult {
  snapshots: HourlySnapshot[];
  conflictCount: number;
}

const SOURCE_PRIORITY: Record<SnapshotSource, number> = {
  cron: 3,
  location_lock: 2,
  manual_check_now: 1,
};

function formatClockWib(checkedAt: string): string {
  const d = new Date(checkedAt);
  if (Number.isNaN(d.getTime())) return '-';
  return `${getWibDateParts(d).formattedClock} WIB`;
}

/**
 * Menyatukan baris pada jam yang sama `(location_key, wib_date, wib_hour)` dengan
 * MEMPRIORITASKAN snapshot resmi `cron` sebagai data utama (tidak ditimpa oleh `manual_check_now`).
 * Snapshot manual tetap utuh di Supabase untuk audit dan dilampirkan hanya sebagai catatan kecil.
 */
export function dedupeHourlySnapshotsByHour(
  rows: HourlySnapshot[],
  order: 'asc' | 'desc' = 'desc'
): DeduplicatedSnapshotResult {
  const groups = new Map<string, HourlySnapshot[]>();

  for (const row of rows) {
    const key = `${row.location_key}__${row.wib_date}__${row.wib_hour}`;
    const list = groups.get(key) ?? [];
    list.push({
      ...row,
      snapshot_source: extractSnapshotSource(row),
    });
    groups.set(key, list);
  }

  const deduped: HourlySnapshot[] = [];

  for (const group of groups.values()) {
    // Prioritaskan sumber `cron` terlebih dahulu, lalu urutkan terbaru berdasarkan `checked_at`
    group.sort((a, b) => {
      const pA = SOURCE_PRIORITY[a.snapshot_source ?? 'cron'] ?? 1;
      const pB = SOURCE_PRIORITY[b.snapshot_source ?? 'cron'] ?? 1;
      if (pB !== pA) return pB - pA;
      return new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime();
    });

    const primary = group[0];
    let manualNote: string | null = null;

    if (primary.snapshot_source === 'cron' && group.length > 1) {
      const latestManual = group
        .filter((g) => g.snapshot_source === 'manual_check_now')
        .sort((a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime())[0];

      if (latestManual) {
        manualNote = `Cek manual ${formatClockWib(latestManual.checked_at)}: ${Number(
          latestManual.center_rain_mm ?? 0
        ).toFixed(2)} mm`;
      }
    }

    deduped.push({
      ...primary,
      same_hour_count: group.length,
      same_hour_conflict: false,
      manual_note: manualNote,
    });
  }

  deduped.sort((a, b) => {
    const diff = new Date(a.checked_at).getTime() - new Date(b.checked_at).getTime();
    return order === 'asc' ? diff : -diff;
  });

  return { snapshots: deduped, conflictCount: 0 };
}

/**
 * Menyusun 1 kalimat kesimpulan singkat perbandingan terhadap riwayat otomatis (`cron`) sebelumnya.
 * Contoh: "Turun dari 2.78 mm (14.00 WIB) ke 0.43 mm (15.00 WIB), tren meluruh."
 */
export function buildPreviousCronComparisonText(
  snapshotsDesc: HourlySnapshot[]
): string | null {
  if (snapshotsDesc.length < 2) {
    return null;
  }

  // Ambil dua snapshot terbaru (prioritaskan yang resmi `cron` bila ada >= 2)
  const cronOnly = snapshotsDesc.filter(
    (s) => (s.snapshot_source ?? extractSnapshotSource(s)) === 'cron'
  );
  const pool = cronOnly.length >= 2 ? cronOnly : snapshotsDesc;

  const latest = pool[0];
  const previous = pool[1];
  if (!latest || !previous) return null;

  const latestMm = Number(latest.center_rain_mm ?? 0);
  const prevMm = Number(previous.center_rain_mm ?? 0);
  const delta = latestMm - prevMm;

  const prevHour = `${String(previous.wib_hour).padStart(2, '0')}.00 WIB`;
  const latestHour = `${String(latest.wib_hour).padStart(2, '0')}.00 WIB`;

  if (delta <= -0.1) {
    return `Turun dari ${prevMm.toFixed(2)} mm (${prevHour}) ke ${latestMm.toFixed(2)} mm (${latestHour}), tren meluruh.`;
  }
  if (delta >= 0.1) {
    return `Naik dari ${prevMm.toFixed(2)} mm (${prevHour}) ke ${latestMm.toFixed(2)} mm (${latestHour}), tren menguat.`;
  }
  return `Stabil dari ${prevMm.toFixed(2)} mm (${prevHour}) ke ${latestMm.toFixed(2)} mm (${latestHour}), tren stabil.`;
}
