import { SECTOR_LABELS_ID } from './geo';
import { DailySummary, RadarAnalysisResult, WeatherStatus } from './types';
import { STATUS_LABELS_ID } from './weather-engine';

const AI_ELIGIBLE_STATUSES: ReadonlySet<WeatherStatus> = new Set([
  'heavy_rain',
  'very_heavy_rain',
  'storm',
]);

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

export function shouldCallAiAdvice(params: {
  status: WeatherStatus;
  lastAiCalledAt: string | null;
  now?: Date;
}): boolean {
  const { status, lastAiCalledAt, now = new Date() } = params;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey.includes('your-gemini-api-key')) {
    return false;
  }

  if (!AI_ELIGIBLE_STATUSES.has(status)) {
    return false;
  }

  if (!lastAiCalledAt) {
    return true;
  }

  const lastTime = new Date(lastAiCalledAt).getTime();
  if (!Number.isFinite(lastTime)) {
    return true;
  }

  return now.getTime() - lastTime >= TWO_HOURS_MS;
}

/**
 * Merangkum pola cuaca 30 hari terakhir dari daily_summary menjadi 1 baris teks padat
 * untuk konteks historis lokal yang hemat token.
 */
export function buildCompact30DayPatternLine(
  summaries: Pick<
    DailySummary,
    'rain_hours_count' | 'max_rain_mm' | 'peak_rain_hour_wib' | 'dominant_origin_sector'
  >[],
  locationLabel: string
): string {
  if (summaries.length === 0) {
    return `Pola 30hr (${locationLabel}): belum ada riwayat harian.`;
  }

  const rainyDays = summaries.filter((d) => d.rain_hours_count > 0 || d.max_rain_mm >= 0.5);
  const maxRain30d = Math.max(...summaries.map((d) => Number(d.max_rain_mm ?? 0)), 0);

  // Hitung jam puncak dan sektor dominan paling sering
  const hourCounts = new Map<number, number>();
  const sectorCounts = new Map<string, number>();

  for (const row of rainyDays) {
    if (typeof row.peak_rain_hour_wib === 'number') {
      hourCounts.set(row.peak_rain_hour_wib, (hourCounts.get(row.peak_rain_hour_wib) ?? 0) + 1);
    }
    if (row.dominant_origin_sector) {
      sectorCounts.set(
        row.dominant_origin_sector,
        (sectorCounts.get(row.dominant_origin_sector) ?? 0) + 1
      );
    }
  }

  const topHour = [...hourCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const topSector = [...sectorCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const hourText =
    typeof topHour === 'number' ? `${String(topHour).padStart(2, '0')}.00 WIB` : '-';
  const sectorText =
    topSector && topSector in SECTOR_LABELS_ID
      ? SECTOR_LABELS_ID[topSector as keyof typeof SECTOR_LABELS_ID]
      : '-';

  return `30hr (${locationLabel}): ${rainyDays.length}/${summaries.length} hr hujan, puncak sering ${hourText} dari ${sectorText}, maks ${maxRain30d.toFixed(1)}mm.`;
}

/**
 * Memanggil Gemini Flash-Lite dengan payload JSON super ringkas + 1 baris pola 30 hari.
 * Hanya dipanggil saat status >= heavy_rain dan cooldown >= 2 jam.
 */
export async function generatePracticalAiAdvice(params: {
  analysis: RadarAnalysisResult;
  locationLabel: string;
  patternLine30d: string;
}): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes('your-gemini-api-key')) {
    return null;
  }

  const { analysis, locationLabel, patternLine30d } = params;

  const compactPayload = {
    loc: locationLabel,
    status: STATUS_LABELS_ID[analysis.status],
    eta: analysis.etaWindow ?? 'sekarang',
    from: analysis.originSector ? SECTOR_LABELS_ID[analysis.originSector] : 'titik lokasi',
    dist_km: analysis.originDistKm,
    wind_kmh: analysis.windKmh,
    gust_kmh: analysis.gustKmh,
    trend: analysis.cloudTrend,
    bmkg: analysis.bmkgWarning ? analysis.bmkgWarning.slice(0, 120) : null,
  };

  const prompt =
    `Data radar: ${JSON.stringify(compactPayload)}\n` +
    `${patternLine30d}\n` +
    `Berikan saran praktis singkat (maksimal 2 kalimat padat Bahasa Indonesia, tanpa sapaan) untuk persiapan warga di lokasi tersebut.`;

  const models = ['gemini-2.5-flash-lite', 'gemini-2.0-flash-lite'];

  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 120,
          },
        }),
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        continue;
      }

      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) {
        return text.replace(/\s+/g, ' ');
      }
    } catch {
      // Lanjut ke fallback model berikutnya atau kembalikan null
    }
  }

  return null;
}
