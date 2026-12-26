interface ProvinceBbox {
  name: string;
  keywords: string[];
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/**
 * Perkiraan bounding box provinsi/wilayah Indonesia untuk mencocokkan
 * feed peringatan dini cuaca BMKG Nowcast dengan koordinat terkunci tanpa API geocoding berbayar.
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
  { name: 'Jawa Timur', keywords: ['jawa timur', 'jatim', 'surabaya', 'malang', 'sidoarjo'], minLat: -8.9, maxLat: -6.7, minLon: 110.8, maxLon: 114.7 },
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

export function detectRegionKeywords(lat: number, lon: number): string[] {
  const matched = INDONESIA_REGIONS.filter(
    (r) => lat >= r.minLat && lat <= r.maxLat && lon >= r.minLon && lon <= r.maxLon
  );
  return matched.flatMap((m) => m.keywords);
}

/**
 * Mengambil feed peringatan dini cuaca resmi BMKG (Nowcast RSS Bahasa Indonesia).
 * Memiliki timeout ketat 4,5 detik dan fallback aman agar kegagalan jaringan BMKG
 * tidak pernah menghentikan radar utama Open-Meteo.
 */
export async function fetchBmkgEarlyWarning(
  lat: number,
  lon: number
): Promise<string | null> {
  // Hanya cek BMKG bila koordinat berada di sekitar wilayah Indonesia
  if (lat < -12 || lat > 7 || lon < 94 || lon > 142) {
    return null;
  }

  const regionKeywords = detectRegionKeywords(lat, lon);
  if (regionKeywords.length === 0) {
    return null;
  }

  const urls = [
    'https://www.bmkg.go.id/alerts/nowcast/id',
    'https://data.bmkg.go.id/DataMKG/MEWS/DigitalForecast/DigitalForecast-Indonesia.xml',
  ];

  try {
    const res = await fetch(urls[0], {
      headers: {
        'User-Agent': 'RadarHujanPribadiPWA/1.0 (+personal-weather-alert)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });

    if (!res.ok) {
      return null;
    }

    const xml = await res.text();
    const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];

    for (const block of itemBlocks) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);

      const title = titleMatch ? stripXmlEntities(titleMatch[1]) : '';
      const desc = descMatch ? stripXmlEntities(descMatch[1]) : '';
      const combinedLower = `${title} ${desc}`.toLowerCase();

      const hit = regionKeywords.some((kw) => combinedLower.includes(kw));
      if (hit) {
        const concise = desc ? `${title}: ${desc}` : title;
        return concise.length > 260 ? `${concise.slice(0, 257)}...` : concise;
      }
    }

    return null;
  } catch {
    // Jika BMKG timeout/down, kembalikan null agar siklus cron tetap sukses
    return null;
  }
}
