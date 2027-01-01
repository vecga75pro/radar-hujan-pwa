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

export function getSourceLabelId(source: SnapshotSource): string {
  if (source === 'manual_check_now') return 'Manual';
  if (source === 'location_lock') return 'Kunci Lokasi';
  return 'Cron';
}

export interface HourlySnapshotGroup {
  key: string;
  location_key: string;
  wib_date: string;
  wib_hour: number;
  summaryLine: string;
  peakRainMm: number;
  count: number;
  items: HourlySnapshot[];
}

function getSourceOrderValue(date: string, hour: number): number {
  const [y, m, d] = date.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
  return Date.UTC(y, m - 1, d, hour, 0, 0);
}

/**
 * Mengelompokkan SELURUH snapshot (cron, manual_check_now, location_lock) per periode jam
 * tanpa membuang satu pun catatan:
 * - Grup jam diurutkan dari terbaru ke terlama (15.00 WIB, 14.00 WIB, dst.)
 * - Di dalam tiap grup, seluruh item diurutkan dari `checked_at` terbaru ke terlama
 * - Setiap grup disertai 1 baris kesimpulan periode (jumlah catatan, puncak, & tren vs jam sebelumnya)
 */
export function groupHourlySnapshotsByHour(
  rows: HourlySnapshot[],
  statusLabels?: Record<string, string>
): HourlySnapshotGroup[] {
  const map = new Map<string, HourlySnapshot[]>();

  for (const row of rows) {
    const key = `${row.location_key}__${row.wib_date}__${row.wib_hour}`;
    const list = map.get(key) ?? [];
    list.push({
      ...row,
      snapshot_source: extractSnapshotSource(row),
    });
    map.set(key, list);
  }

  const rawGroups = [...map.entries()].map(([key, items]) => {
    items.sort(
      (a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime()
    );
    const first = items[0];
    const peakRainMm = Number(
      Math.max(...items.map((i) => Number(i.center_rain_mm ?? 0)), 0).toFixed(2)
    );
    const peakItem =
      items.find((i) => Number(i.center_rain_mm ?? 0) === peakRainMm) ?? first;
    const peakStatusLabel =
      statusLabels?.[peakItem.status] ?? peakItem.status;

    return {
      key,
      location_key: first.location_key,
      wib_date: first.wib_date,
      wib_hour: first.wib_hour,
      sortScore: getSourceOrderValue(first.wib_date, first.wib_hour),
      peakRainMm,
      peakStatusLabel,
      count: items.length,
      items,
    };
  });

  rawGroups.sort((a, b) => b.sortScore - a.sortScore);

  return rawGroups.map((g, idx) => {
    const prevGroup = rawGroups[idx + 1] ?? null;
    let trendPart = '';

    if (prevGroup) {
      const delta = g.peakRainMm - prevGroup.peakRainMm;
      const prevHourLabel = `${String(prevGroup.wib_hour).padStart(2, '0')}.00 WIB`;
      if (delta <= -0.1) {
        trendPart = ` · turun dari ${prevGroup.peakRainMm.toFixed(2)} mm (${prevHourLabel})`;
      } else if (delta >= 0.1) {
        trendPart = ` · naik dari ${prevGroup.peakRainMm.toFixed(2)} mm (${prevHourLabel})`;
      } else {
        trendPart = ` · stabil dibanding ${prevHourLabel}`;
      }
    }

    const summaryLine = `${g.count} catatan · puncak ${g.peakRainMm.toFixed(2)} mm (${g.peakStatusLabel})${trendPart}`;

    return {
      key: g.key,
      location_key: g.location_key,
      wib_date: g.wib_date,
      wib_hour: g.wib_hour,
      summaryLine,
      peakRainMm: g.peakRainMm,
      count: g.count,
      items: g.items,
    };
  });
}

export function formatActualClockWib(checkedAt: string): string {
  const d = new Date(checkedAt);
  if (Number.isNaN(d.getTime())) return '-';
  return `${getWibDateParts(d).formattedClock} WIB`;
}

/**
 * Menyusun 1 kalimat kesimpulan singkat perbandingan snapshot paling baru (`latest` berdasar `checked_at`):
 * - Jika `latest` adalah `manual_check_now` atau `location_lock`: bandingkan dengan snapshot `cron`
 *   terakhir yang `checked_at`-nya lebih awal dari `latest`.
 * - Jika `latest` adalah `cron`: bandingkan dengan snapshot `cron` sebelumnya.
 * Selalu menampilkan jam aktual (`checked_at`) & label sumber agar tidak pernah tampil "15.00 WIB ke 15.00 WIB".
 */
export function buildPreviousCronComparisonText(
  snapshots: HourlySnapshot[]
): string | null {
  if (snapshots.length < 2) {
    return null;
  }

  const ordered = [...snapshots]
    .map((s) => ({
      ...s,
      snapshot_source: extractSnapshotSource(s),
    }))
    .sort(
      (a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime()
    );

  const latest = ordered[0];
  const latestTimeMs = new Date(latest.checked_at).getTime();
  if (!Number.isFinite(latestTimeMs)) return null;

  const latestSource = latest.snapshot_source ?? 'cron';

  // Cari snapshot cron terakhir yang checked_at-nya lebih awal dari latest
  const previousCron = ordered.find(
    (s) =>
      s.id !== latest.id &&
      (s.snapshot_source ?? 'cron') === 'cron' &&
      new Date(s.checked_at).getTime() < latestTimeMs
  );

  const reference =
    previousCron ??
    ordered.find(
      (s) => s.id !== latest.id && new Date(s.checked_at).getTime() < latestTimeMs
    );

  if (!reference) return null;

  const refSource = reference.snapshot_source ?? 'cron';
  const latestMm = Number(latest.center_rain_mm ?? 0);
  const refMm = Number(reference.center_rain_mm ?? 0);
  const delta = latestMm - refMm;

  const refLabel = `${getSourceLabelId(refSource)} ${formatActualClockWib(reference.checked_at)}`;
  const latestLabel = `${getSourceLabelId(latestSource)} ${formatActualClockWib(latest.checked_at)}`;

  if (delta <= -0.1) {
    return `Turun dari ${refMm.toFixed(2)} mm (${refLabel}) ke ${latestMm.toFixed(2)} mm (${latestLabel}), tren meluruh.`;
  }
  if (delta >= 0.1) {
    return `Naik dari ${refMm.toFixed(2)} mm (${refLabel}) ke ${latestMm.toFixed(2)} mm (${latestLabel}), tren menguat.`;
  }
  return `Stabil dari ${refMm.toFixed(2)} mm (${refLabel}) ke ${latestMm.toFixed(2)} mm (${latestLabel}), tren stabil.`;
}
