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

/**
 * Mencegah duplikasi baris konflik pada jam yang sama `(location_key, wib_date, wib_hour)`
 * di tampilan Riwayat Harian, sembari mendeteksi bila ada selisih tajam antar-baris pada jam yang sama.
 * Data asli di Supabase tidak dihapus.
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
  let conflictCount = 0;

  for (const group of groups.values()) {
    // Urutkan terbaru di indeks 0 berdasarkan checked_at
    group.sort(
      (a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime()
    );
    const latest = group[0];

    let hasConflict = false;
    if (group.length > 1) {
      const rains = group.map((g) => Number(g.center_rain_mm ?? 0));
      const statuses = new Set(group.map((g) => g.status));
      const rainSpread = Math.max(...rains) - Math.min(...rains);
      hasConflict = rainSpread >= 0.5 || statuses.size > 1;
      if (hasConflict) {
        conflictCount += 1;
      }
    }

    deduped.push({
      ...latest,
      same_hour_count: group.length,
      same_hour_conflict: hasConflict,
    });
  }

  deduped.sort((a, b) => {
    const diff = new Date(a.checked_at).getTime() - new Date(b.checked_at).getTime();
    return order === 'asc' ? diff : -diff;
  });

  return { snapshots: deduped, conflictCount };
}
