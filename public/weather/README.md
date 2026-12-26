# Placeholder Aset SVG Status Cuaca

Untuk mengganti ikon Lucide/emoji bawaan di `components/WeatherIcon.tsx` dengan ilustrasi SVG kustom tanpa menyentuh kode backend:

1. Taruh 6 file SVG berikut di folder `public/weather/` ini:
   - `none.svg`
   - `drizzle.svg`
   - `light_rain.svg`
   - `heavy_rain.svg`
   - `very_heavy_rain.svg`
   - `storm.svg`
2. Ubah konstanta `export const USE_CUSTOM_SVG_ASSETS = true;` pada `components/WeatherIcon.tsx`.
