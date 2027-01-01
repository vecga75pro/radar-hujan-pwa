import { BmkgAuditMetadata, BmkgRawAlertMeta } from './types';

interface ProvinceBbox {
  name: string;
  keywords: string[];
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/**
 * Bounding box provinsi/wilayah Indonesia untuk mencocokkan feed peringatan dini BMKG
 * dengan koordinat terkunci tanpa API geocoding berbayar.
 */
const INDONESIA_REGIONS: ProvinceBbox[] = [
  { name: 'Aceh', keywords: ['aceh'], minLat: 2.0, maxLat: 6.1, minLon: 95.0, maxLon: 98.4 },
  { name: 'Sumatera Utara', keywords: ['sumatera utara', 'sumut'], minLat: 0.5, maxLat: 4.3, minLon: 97.0, maxLon: 100.5 },
  { name: 'Sumatera Barat', keywords: ['sumatera barat', 'sumbar'], minLat: -3.5, maxLat: 0.9, minLon: 98.5, maxLon: 101.9 },
  { name: 'Riau & Kepri', keywords: ['riau', 'kepulauan riau', 'kepri'], minLat: -1.2, maxLat: 4.8, minLon: 100.0, maxLon: 109.2 },
  { name: 'Jambi & Bengkulu', keywords: ['jambi', 'bengkulu'], minLat: -4.9, maxLat: -0.7, minLon: 101.0, maxLon: 104.6 },
  { name: 'Sumatera Selatan & Babel', keywords: ['sumatera selatan', 'sumsel', 'bangka', 'belitung'], minLat: -4.9, maxLat: -1.4, minLon: 102.0, maxLon: 108.9 },
  { name: 'Lampung', keywords: ['lampung'], minLat: -6.2, maxLat: -3.7, minLon: 103.5, maxLon: 106.0 },
  { name: 'Banten & Jabodetabek', keywords: ['banten', 'jakarta', 'jabodetabek', 'tangerang', 'bogor', 'depok', 'bekasi'], minLat: -7.1, maxLat: -5.8, minLon: 105.0, maxLon: 107.2 },
  { name: 'Jawa Barat', keywords: ['jawa barat', 'jabar'], minLat: -7.9, maxLat: -5.9, minLon: 106.3, maxLon: 108.9 },
  { name: 'Jawa Tengah & DIY', keywords: ['jawa tengah', 'jateng', 'yogyakarta', 'diy'], minLat: -8.3, maxLat: -6.3, minLon: 108.5, maxLon: 111.7 },
  { name: 'Jawa Timur', keywords: ['jawa timur', 'jatim'], minLat: -8.9, maxLat: -6.7, minLon: 110.8, maxLon: 114.7 },
  { name: 'Bali & Nusa Tenggara', keywords: ['bali', 'nusa tenggara', 'ntb', 'ntt', 'lombok'], minLat: -11.1, maxLat: -8.0, minLon: 114.4, maxLon: 125.3 },
  { name: 'Kalimantan Barat', keywords: ['kalimantan barat', 'kalbar'], minLat: -3.1, maxLat: 2.1, minLon: 108.5, maxLon: 114.2 },
  { name: 'Kalimantan Tengah & Selatan', keywords: ['kalimantan tengah', 'kalteng', 'kalimantan selatan', 'kalsel'], minLat: -4.3, maxLat: 0.8, minLon: 110.7, maxLon: 116.6 },
  { name: 'Kalimantan Timur & Utara', keywords: ['kalimantan timur', 'kaltim', 'kalimantan utara', 'kaltara', 'ikn'], minLat: -2.5, maxLat: 4.5, minLon: 113.8, maxLon: 119.1 },
  { name: 'Sulawesi Selatan & Barat', keywords: ['sulawesi selatan', 'sulsel', 'sulawesi barat', 'sulbar', 'makassar'], minLat: -7.5, maxLat: -0.8, minLon: 118.7, maxLon: 122.3 },
  { name: 'Sulawesi Tengah & Tenggara', keywords: ['sulawesi tengah', 'sulteng', 'sulawesi tenggara', 'sultra'], minLat: -6.0, maxLat: 1.4, minLon: 119.4, maxLon: 124.7 },
  { name: 'Sulawesi Utara & Gorontalo', keywords: ['sulawesi utara', 'sulut', 'gorontalo'], minLat: 0.1, maxLat: 5.6, minLon: 121.1, maxLon: 127.2 },
  { name: 'Maluku', keywords: ['maluku'], minLat: -9.0, maxLat: 2.7, minLon: 124.0, maxLon: 135.0 },
  { name: 'Papua', keywords: ['papua'], minLat: -9.2, maxLat: 0.9, minLon: 130.0, maxLon: 141.1 },
];

export const HOME_TARGET_AREAS = ['SIDOARJO', 'SURABAYA', 'GRESIK'] as const;

export const SIDOARJO_KECAMATAN_WHITELIST = [
  'BALONGBENDO',
  'BUDURAN',
  'CANDI',
  'GEDANGAN',
  'JABON',
  'KREMBUNG',
  'KRIAN',
  'PORONG',
  'PRAMBON',
  'SEDATI',
  'SIDOARJO',
  'SUKODONO',
  'TAMAN',
  'TANGGULANGIN',
  'TARIK',
  'TULANGAN',
  'WARU',
  'WONOAYU',
] as const;

export const SURABAYA_KECAMATAN_WHITELIST = [
  'ASEMROWO',
  'BENOWO',
  'BUBUTAN',
  'BULAK',
  'DUKUH PAKIS',
  'GAYUNGAN',
  'GENTENG',
  'GUBENG',
  'GUNUNG ANYAR',
  'JAMBANGAN',
  'KARANG PILANG',
  'KENJERAN',
  'KREMBANGAN',
  'LAKARSANTRI',
  'MULYOREJO',
  'PABEAN CANTIAN',
  'PAKAL',
  'RUNGKUT',
  'SAMBIKEREP',
  'SAWAHAN',
  'SEMAMPIR',
  'SIMOKERTO',
  'SUKOLILO',
  'SUKOMANUNGGAL',
  'TAMBAKSARI',
  'TANDES',
  'TEGALSARI',
  'TENGGILIS MEJOYO',
  'WIYUNG',
  'WONOCOLO',
  'WONOKROMO',
] as const;

export const GRESIK_SELATAN_KECAMATAN_WHITELIST = [
  'DRIYOREJO',
  'KEDAMEAN',
  'MENGANTI',
  'WRINGINANOM',
  'CERME',
  'BENJENG',
  'BALONGPANGGANG',
] as const;

export const NO_SPECIFIC_LOCAL_WARNING_TEXT =
  'Tidak ada peringatan spesifik Sidoarjo/Surabaya/Gresik';

const OTHER_PROVINCE_TOKENS = [
  'aceh',
  'sumatera utara',
  'sumatera barat',
  'sumatera selatan',
  'riau',
  'kepulauan riau',
  'jambi',
  'bengkulu',
  'lampung',
  'bangka belitung',
  'banten',
  'dki jakarta',
  'jakarta',
  'jawa barat',
  'jawa tengah',
  'di yogyakarta',
  'yogyakarta',
  'bali',
  'nusa tenggara barat',
  'nusa tenggara timur',
  'ntb',
  'ntt',
  'kalimantan barat',
  'kalimantan tengah',
  'kalimantan selatan',
  'kalimantan timur',
  'kalimantan utara',
  'sulawesi utara',
  'sulawesi tengah',
  'sulawesi selatan',
  'sulawesi tenggara',
  'sulawesi barat',
  'gorontalo',
  'maluku',
  'maluku utara',
  'papua',
];

function stripXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalisasi teks wilayah untuk pencocokan batas kata/frasa yang aman dari salah cocok substring.
 * Contoh: "KAB. SIDOARJO: Taman, Waru." -> "KAB SIDOARJO TAMAN WARU"
 */
export function normalizeAreaText(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasPhraseBoundaryMatch(normalizedText: string, phrase: string): boolean {
  const normPhrase = normalizeAreaText(phrase);
  if (!normPhrase) return false;
  const regex = new RegExp(`(?:^|\\s)${escapeRegExp(normPhrase)}(?:\\s|$)`);
  return regex.test(normalizedText);
}

export function detectRegionKeywords(lat: number, lon: number): string[] {
  const matched = INDONESIA_REGIONS.filter(
    (r) => lat >= r.minLat && lat <= r.maxLat && lon >= r.minLon && lon <= r.maxLon
  );
  return matched.flatMap((m) => m.keywords);
}

/**
 * Menentukan apakah koordinat aktif berada di area rumah Geluran / Sidoarjo / Surabaya / Gresik.
 */
export function isGreaterSurabayaHomeArea(
  lat: number,
  lon: number,
  locationKey?: string,
  locationLabel?: string
): boolean {
  const inBox = lat >= -7.7 && lat <= -6.8 && lon >= 112.2 && lon <= 113.1;
  const labelLower = (locationLabel ?? '').toLowerCase();
  const matchesLabel =
    labelLower.includes('geluran') ||
    labelLower.includes('sidoarjo') ||
    labelLower.includes('surabaya') ||
    labelLower.includes('gresik');

  if (locationKey === 'home' && inBox) return true;
  return inBox || matchesLabel;
}

/**
 * Mengecek apakah teks mengandung zona waktu selain WIB (WITA atau WIT).
 * Jika mengandung WITA atau WIT, alert wajib ditolak untuk koordinat WIB (Jawa Timur).
 */
export function hasNonWibTimezone(text: string): boolean {
  return /\b(WITA|WIT)\b/i.test(text);
}

/**
 * Mencocokkan target wilayah (Kab/Kota + whitelist kecamatan Sidoarjo, Surabaya, Gresik Selatan)
 * menggunakan normalisasi teks dan pencocokan batas kata/frasa sehingga aman dari salah cocok substring
 * (misal "TAMAN" tidak cocok dengan "TAMANSARI").
 */
export function matchTargetAreas(
  text: string,
  targets: readonly string[] = HOME_TARGET_AREAS
): string[] {
  const normalized = normalizeAreaText(text);
  const found: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (label: string) => {
    if (!seen.has(label)) {
      seen.add(label);
      found.push(label);
    }
  };

  // 1. Level Kota / Kabupaten
  for (const target of targets) {
    const t = normalizeAreaText(target);
    if (!hasPhraseBoundaryMatch(normalized, t)) continue;

    if (hasPhraseBoundaryMatch(normalized, `KOTA ${t}`)) {
      pushUnique(`KOTA ${t}`);
    } else if (
      hasPhraseBoundaryMatch(normalized, `KAB ${t}`) ||
      hasPhraseBoundaryMatch(normalized, `KABUPATEN ${t}`)
    ) {
      pushUnique(`KAB. ${t}`);
    } else {
      pushUnique(t);
    }
  }

  // 2. Whitelist kecamatan Sidoarjo, Surabaya, dan Gresik Selatan
  const kecamatanGroups: ReadonlyArray<readonly string[]> = [
    SIDOARJO_KECAMATAN_WHITELIST,
    SURABAYA_KECAMATAN_WHITELIST,
    GRESIK_SELATAN_KECAMATAN_WHITELIST,
  ];

  for (const group of kecamatanGroups) {
    for (const kec of group) {
      if (hasPhraseBoundaryMatch(normalized, kec)) {
        pushUnique(kec);
      }
    }
  }

  return found;
}

/**
 * Mengecek apakah item BMKG secara tegas berasal dari Provinsi Jawa Timur
 * dan bukan dari provinsi lain (misal Bali, NTB, NTT, Sulawesi, Jateng, Jabar, dll.).
 */
function isJawaTimurAlert(title: string, desc: string): boolean {
  const titleLower = title.toLowerCase();
  const combinedLower = `${title} ${desc}`.toLowerCase();

  const explicitlyJatim =
    combinedLower.includes('jawa timur') || /\bjatim\b/i.test(combinedLower);

  const titleMentionsOtherProvince = OTHER_PROVINCE_TOKENS.some((prov) =>
    titleLower.includes(prov)
  );

  if (titleMentionsOtherProvince && !titleLower.includes('jawa timur') && !/\bjatim\b/i.test(titleLower)) {
    return false;
  }

  return explicitlyJatim;
}

/**
 * Menyusun ringkasan peringatan yang ringkas HANYA untuk wilayah & kecamatan yang cocok,
 * tanpa daftar panjang kecamatan di luar Sidoarjo/Surabaya/Gresik Selatan.
 */
function buildConciseLocalSummary(
  title: string,
  desc: string,
  matchedAreas: string[]
): string {
  const areaLabel = matchedAreas.join(', ');
  const timeMatch = desc.match(/(\d{1,2}[:.]\d{2}\s*WIB(?:\s*(?:s\.?d\.?|hingga|-|–)\s*(?:pukul\s*)?\d{1,2}[:.]\d{2}\s*WIB)?)/i);
  const timeNote = timeMatch ? ` (${timeMatch[1].replace(/\s+/g, ' ').trim()})` : '';
  const cleanTitle = title.replace(/\s+/g, ' ').trim();

  if (matchedAreas.length > 0) {
    return `${cleanTitle} — Wilayah cocok: ${areaLabel}${timeNote}.`;
  }
  return `${cleanTitle}${timeNote}.`;
}

export interface ParsedBmkgItem {
  title: string;
  description: string;
  pubDate: string | null;
}

export function parseBmkgRssItems(xml: string): ParsedBmkgItem[] {
  const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  return itemBlocks.map((block) => {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);
    const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

    return {
      title: titleMatch ? stripXmlEntities(titleMatch[1]) : '',
      description: descMatch ? stripXmlEntities(descMatch[1]) : '',
      pubDate: pubDateMatch ? stripXmlEntities(pubDateMatch[1]) : null,
    };
  });
}

/**
 * Filter keras sumber & wilayah feed BMKG (murni & deterministik).
 */
export function filterBmkgAlertsForLocation(params: {
  items: ParsedBmkgItem[];
  lat: number;
  lon: number;
  locationKey?: string;
  locationLabel?: string;
  fetchedAt?: string;
}): { warningText: string | null; meta: BmkgAuditMetadata } {
  const {
    items,
    lat,
    lon,
    locationKey,
    locationLabel,
    fetchedAt = new Date().toISOString(),
  } = params;

  const isHomeLocalScope = isGreaterSurabayaHomeArea(lat, lon, locationKey, locationLabel);
  const regionKeywords = detectRegionKeywords(lat, lon);
  const isJatimBox = lat >= -8.9 && lat <= -6.7 && lon >= 110.8 && lon <= 114.7;

  const auditAlerts: BmkgRawAlertMeta[] = [];
  const acceptedSummaries: string[] = [];
  const allMatchedAreas = new Set<string>();
  let rejectedCount = 0;

  for (const item of items) {
    const combined = `${item.title} ${item.description}`;
    const combinedLower = combined.toLowerCase();

    // 1. Tolak alert dengan zona waktu selain WIB untuk wilayah WIB (termasuk Jawa Timur)
    if (isJatimBox && hasNonWibTimezone(combined)) {
      rejectedCount += 1;
      auditAlerts.push({
        title: item.title,
        description: item.description.slice(0, 500),
        pubDate: item.pubDate,
        matchedAreas: [],
        accepted: false,
        rejectReason: 'non_wib_timezone',
      });
      continue;
    }

    if (isHomeLocalScope) {
      const fromJatim = isJawaTimurAlert(item.title, item.description);
      const matchedAreas = matchTargetAreas(combined, HOME_TARGET_AREAS);

      if (!fromJatim) {
        rejectedCount += 1;
        auditAlerts.push({
          title: item.title,
          description: item.description.slice(0, 500),
          pubDate: item.pubDate,
          matchedAreas: [],
          accepted: false,
          rejectReason: 'outside_jawa_timur',
        });
        continue;
      }

      if (matchedAreas.length === 0) {
        rejectedCount += 1;
        auditAlerts.push({
          title: item.title,
          description: item.description.slice(0, 500),
          pubDate: item.pubDate,
          matchedAreas: [],
          accepted: false,
          rejectReason: 'no_sidoarjo_surabaya_gresik_match',
        });
        continue;
      }

      for (const a of matchedAreas) allMatchedAreas.add(a);
      auditAlerts.push({
        title: item.title,
        description: item.description.slice(0, 500),
        pubDate: item.pubDate,
        matchedAreas,
        accepted: true,
        rejectReason: null,
      });
      acceptedSummaries.push(buildConciseLocalSummary(item.title, item.description, matchedAreas));
      continue;
    }

    // Mode lokasi lain (travel di luar Surabaya Raya): tetap terapkan filter wilayah ketat
    const matchesRegion = regionKeywords.some((kw) => combinedLower.includes(kw));
    if (!matchesRegion) {
      rejectedCount += 1;
      auditAlerts.push({
        title: item.title,
        description: item.description.slice(0, 500),
        pubDate: item.pubDate,
        matchedAreas: [],
        accepted: false,
        rejectReason: 'outside_active_region',
      });
      continue;
    }

    auditAlerts.push({
      title: item.title,
      description: item.description.slice(0, 500),
      pubDate: item.pubDate,
      matchedAreas: [],
      accepted: true,
      rejectReason: null,
    });
    const concise = item.description ? `${item.title}: ${item.description}` : item.title;
    acceptedSummaries.push(concise.length > 220 ? `${concise.slice(0, 217)}...` : concise);
  }

  if (isHomeLocalScope) {
    const hasLocalMatch = acceptedSummaries.length > 0;
    const displayMessage = hasLocalMatch
      ? acceptedSummaries.slice(0, 2).join(' | ')
      : NO_SPECIFIC_LOCAL_WARNING_TEXT;
    const regionalNote = hasLocalMatch
      ? 'Cakupan difilter khusus Sidoarjo, Surabaya, dan Gresik Selatan (Jawa Timur, WIB).'
      : `Cakupan regional: ${rejectedCount} alert BMKG lain disaring karena di luar Sidoarjo/Surabaya/Gresik Selatan, luar Jawa Timur, atau zona waktu non-WIB.`;

    return {
      warningText: hasLocalMatch ? displayMessage : null,
      meta: {
        source: 'BMKG_NOWCAST_RSS',
        fetchedAt,
        scope: 'local_sidoarjo_surabaya_gresik',
        provinceFilter: 'Jawa Timur',
        targetAreas: [...HOME_TARGET_AREAS],
        matchedAreas: [...allMatchedAreas],
        totalFeedItems: items.length,
        acceptedCount: acceptedSummaries.length,
        rejectedCount,
        hasLocalMatch,
        displayMessage,
        regionalNote,
        alerts: auditAlerts,
        fetchError: null,
      },
    };
  }

  const hasMatch = acceptedSummaries.length > 0;
  return {
    warningText: hasMatch ? acceptedSummaries[0] : null,
    meta: {
      source: 'BMKG_NOWCAST_RSS',
      fetchedAt,
      scope: isJatimBox ? 'regional_jatim' : 'regional_other',
      provinceFilter: isJatimBox ? 'Jawa Timur' : null,
      targetAreas: [],
      matchedAreas: [],
      totalFeedItems: items.length,
      acceptedCount: acceptedSummaries.length,
      rejectedCount,
      hasLocalMatch: hasMatch,
      displayMessage: hasMatch ? acceptedSummaries[0] : 'Tidak ada peringatan dini BMKG aktif untuk wilayah ini.',
      regionalNote: hasMatch ? 'Cakupan regional sesuai koordinat terkunci.' : null,
      alerts: auditAlerts,
      fetchError: null,
    },
  };
}

/**
 * Mengambil feed peringatan dini cuaca resmi BMKG (Nowcast RSS Bahasa Indonesia)
 * lengkap dengan filter keras wilayah & metadata audit mentah.
 */
export async function fetchBmkgEarlyWarningWithMeta(
  lat: number,
  lon: number,
  locationKey?: string,
  locationLabel?: string
): Promise<{ warningText: string | null; meta: BmkgAuditMetadata }> {
  const fetchedAt = new Date().toISOString();
  const isHomeLocalScope = isGreaterSurabayaHomeArea(lat, lon, locationKey, locationLabel);

  if (lat < -12 || lat > 7 || lon < 94 || lon > 142) {
    return {
      warningText: null,
      meta: {
        source: 'BMKG_NOWCAST_RSS',
        fetchedAt,
        scope: 'outside_indonesia',
        provinceFilter: null,
        targetAreas: [],
        matchedAreas: [],
        totalFeedItems: 0,
        acceptedCount: 0,
        rejectedCount: 0,
        hasLocalMatch: false,
        displayMessage: 'Koordinat berada di luar cakupan wilayah BMKG Indonesia.',
        regionalNote: null,
        alerts: [],
        fetchError: null,
      },
    };
  }

  const url = 'https://www.bmkg.go.id/alerts/nowcast/id';

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'RadarHujanPribadiPWA/1.0 (+personal-weather-alert)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });

    if (!res.ok) {
      throw new Error(`BMKG HTTP ${res.status}`);
    }

    const xml = await res.text();
    const items = parseBmkgRssItems(xml);

    return filterBmkgAlertsForLocation({
      items,
      lat,
      lon,
      locationKey,
      locationLabel,
      fetchedAt,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'BMKG fetch error';
    return {
      warningText: null,
      meta: {
        source: 'BMKG_NOWCAST_RSS',
        fetchedAt,
        scope: isHomeLocalScope ? 'local_sidoarjo_surabaya_gresik' : 'regional_other',
        provinceFilter: isHomeLocalScope ? 'Jawa Timur' : null,
        targetAreas: isHomeLocalScope ? [...HOME_TARGET_AREAS] : [],
        matchedAreas: [],
        totalFeedItems: 0,
        acceptedCount: 0,
        rejectedCount: 0,
        hasLocalMatch: false,
        displayMessage: isHomeLocalScope
          ? NO_SPECIFIC_LOCAL_WARNING_TEXT
          : 'Feed BMKG sedang tidak dapat diakses.',
        regionalNote: isHomeLocalScope
          ? 'Cakupan regional: koneksi ke feed BMKG sementara gagal, tidak menampilkan alert cadangan dari luar wilayah.'
          : null,
        alerts: [],
        fetchError: message,
      },
    };
  }
}

export async function fetchBmkgEarlyWarning(
  lat: number,
  lon: number,
  locationKey?: string,
  locationLabel?: string
): Promise<string | null> {
  const res = await fetchBmkgEarlyWarningWithMeta(lat, lon, locationKey, locationLabel);
  return res.warningText;
}
