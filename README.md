# Radar Peringatan Dini Hujan Pribadi 30 km (PWA)

Aplikasi web ringan **Progressive Web App (PWA)** berbasis **Next.js (App Router, TypeScript, Tailwind CSS)** dan **Supabase** untuk peringatan dini hujan pribadi dalam radius **30 km** di sekitar koordinat yang dikunci secara manual. Dirancang **100% Rp 0 (Free Tier)** untuk berjalan di **Vercel** + **Supabase** + **cron-job.org**.

---

## Fitur & Prinsip Arsitektur

1. **Aturan Kunci Lokasi Manual (Anti-Overwrite GPS):**
   - Membuka halaman atau PWA **tidak pernah** meminta GPS otomatis ataupun menimpa koordinat aktif.
   - Setup awal menyimpan `home_lat` & `home_lon`, sekaligus mengunci `locked_lat`, `locked_lon`, `locked_location_key = 'home'`, `location_locked = true`.
   - `GET /api/cron/weather-check` selalu menggunakan `locked_lat` & `locked_lon` dari Supabase.
   - `POST /api/location/lock` hanya dipanggil saat pengguna menekan **Request Lokasi Baru** (`locked_location_key = 'travel_<lat_rounded>_<lon_rounded>'`) atau **Kunci ke Rumah** (`locked_location_key = 'home'`), menjaga riwayat `daily_summary` rumah tidak tercampur dengan perjalanan.

2. **Inti Radar Deterministik = 0 Token AI:**
   - **1 Panggilan Batch Open-Meteo:** Mengambil 17 titik sekaligus (1 pusat + 8 arah mata angin di cincin 15 km + 8 arah mata angin di cincin 30 km).
   - **Peringatan Dini Resmi BMKG:** Memeriksa feed peringatan dini BMKG wilayah Indonesia dengan fallback aman.
   - **Deteksi Tumbuh / Luruh Awan & Proyeksi Vektor Angin:** Membandingkan siklus saat ini terhadap `hourly_snapshots` 1 jam lalu dan memproyeksikan vektor kecepatan/arah angin menuju pusat untuk menghasilkan `status`, `eta_window` (`xx.xx–xx.xx WIB`), `wind_kmh`, `origin_sector`, `origin_dist_km`, serta `summary_text` deterministik.

3. **AI Saran Praktis Hemat & Web Push Notification:**
   - **Gemini Flash-Lite:** Hanya dipanggil apabila `status` termasuk `'heavy_rain' | 'very_heavy_rain' | 'storm'` **DAN** selisih dari `last_ai_called_at` >= 2 jam, menggunakan payload JSON ringkas + 1 baris pola 30 hari dari `daily_summary`.
   - **Agregasi Harian & Pembersihan Otomatis:** Pada jam `00:00 WIB`, cron mengagregasi 24 jam sebelumnya ke `daily_summary` (permanen) dan memanggil RPC `cleanup_old_hourly_snapshots()`.
   - **Web Push + Jam Senyap:** Menghormati cooldown anti-spam dan jam senyap (`quiet_start_hour` s.d. `quiet_end_hour`, hanya mengizinkan `'heavy_rain'` ke atas saat jam senyap).

---

## Panduan Setup & Deploy (Rp 0 Free Tier)

### 1. Setup Database Supabase
1. Buat project gratis di [Supabase](https://supabase.com).
2. Buka **SQL Editor**, tempel seluruh isi file [`supabase/schema.sql`](./supabase/schema.sql), lalu klik **Run**.
3. Ambil `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` dari **Project Settings -> API**.

### 2. Generate VAPID Keys & Konfigurasi Environment
```bash
npm install
cp .env.example .env.local
npm run generate:vapid
```
Isi seluruh variabel di `.env.local` (dan di **Vercel -> Project Settings -> Environment Variables**):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET` (buat string acak kuat, misal `openssl rand -hex 32`)
- `GEMINI_API_KEY` (opsional, dari Google AI Studio untuk saran saat hujan lebat)
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`

### 3. Jalankan Lokal & Deploy ke Vercel
```bash
npm run dev
```
Deploy repository ke **Vercel** (Hobby Free Tier). Aplikasi ini sengaja **tidak** memakai Vercel Hobby Cron (yang dibatasi 1x sehari) maupun GitHub Actions.

### 4. Jadwalkan Cron 1 Jam di `cron-job.org`
1. Buat akun gratis di [cron-job.org](https://cron-job.org).
2. Buat Cronjob baru:
   - **URL:** `https://<domain-vercel-anda>.vercel.app/api/cron/weather-check`
   - **Execution Schedule:** Setiap 1 jam (misal menit `:00` setiap jam, timezone `Asia/Jakarta`).
   - **Request Method:** `GET`
   - **Headers (Tab Advanced):**
     - Key: `Authorization`
     - Value: `Bearer <ISI_DENGAN_CRON_SECRET_ANDA>`
3. Buka PWA di HP Anda, lakukan **Simpan & Kunci Rumah**, klik **Aktifkan Notifikasi**, dan pilih **Add to Home Screen**.

---

## Mengganti Placeholder Ikon Cuaca ke SVG Kustom

Komponen [`components/WeatherIcon.tsx`](./components/WeatherIcon.tsx) menggunakan ikon Lucide + emoji secara bawaan. Untuk menggantinya dengan SVG kustom tanpa menyentuh backend:
1. Taruh file `none.svg`, `drizzle.svg`, `light_rain.svg`, `heavy_rain.svg`, `very_heavy_rain.svg`, dan `storm.svg` ke dalam `public/weather/`.
2. Ubah `export const USE_CUSTOM_SVG_ASSETS = true;` di `components/WeatherIcon.tsx`.
