-- ============================================================================
-- Radar Peringatan Dini Hujan Pribadi (Radius 30 km) - Supabase SQL Schema
-- Jalankan seluruh skrip ini di Supabase SQL Editor (100% Free Tier Friendly)
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Pengaturan Lokasi Terkunci & Preferensi Notifikasi (Singleton id = 1)
create table if not exists public.user_settings (
  id smallint primary key default 1 check (id = 1),
  home_lat double precision,
  home_lon double precision,
  home_label text not null default 'Rumah',
  locked_lat double precision,
  locked_lon double precision,
  locked_label text not null default 'Rumah',
  locked_location_key text not null default 'home',
  location_locked boolean not null default false,
  location_updated_at timestamptz,
  quiet_start_hour smallint not null default 22 check (quiet_start_hour between 0 and 23),
  quiet_end_hour smallint not null default 6 check (quiet_end_hour between 0 and 23),
  min_notify_status text not null default 'light_rain'
    check (min_notify_status in ('drizzle', 'light_rain', 'heavy_rain', 'very_heavy_rain', 'storm')),
  notify_cooldown_minutes integer not null default 90 check (notify_cooldown_minutes >= 0),
  last_notified_at timestamptz,
  last_notified_status text,
  last_ai_called_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Pastikan baris singleton tersedia
insert into public.user_settings (id)
values (1)
on conflict (id) do nothing;

-- 2. Snapshot Siklus Per Jam (Disimpan sementara, dibersihkan otomatis via RPC)
create table if not exists public.hourly_snapshots (
  id uuid primary key default gen_random_uuid(),
  checked_at timestamptz not null default now(),
  wib_date date not null,
  wib_hour smallint not null check (wib_hour between 0 and 23),
  location_key text not null,
  location_label text not null default 'Rumah',
  lat double precision not null,
  lon double precision not null,
  status text not null
    check (status in ('none', 'drizzle', 'light_rain', 'heavy_rain', 'very_heavy_rain', 'storm')),
  eta_window text,
  wind_kmh numeric(5,1) not null default 0,
  wind_deg smallint not null default 0,
  gust_kmh numeric(5,1) not null default 0,
  temp_c numeric(4,1),
  humidity_pct smallint,
  center_rain_mm numeric(6,2) not null default 0,
  max_sector_rain_mm numeric(6,2) not null default 0,
  origin_sector text,
  origin_dist_km smallint not null default 0,
  cloud_trend text not null default 'stable'
    check (cloud_trend in ('growing', 'decaying', 'stable')),
  bmkg_warning text,
  summary_text text not null,
  ai_advice text,
  sector_samples jsonb not null default '[]'::jsonb
);

create index if not exists idx_hourly_snapshots_loc_checked
  on public.hourly_snapshots (location_key, checked_at desc);

create index if not exists idx_hourly_snapshots_wib_date
  on public.hourly_snapshots (wib_date desc, location_key);

-- 3. Ringkasan Harian Permanen (Agregasi jam 00:00 WIB, dipisah per location_key)
create table if not exists public.daily_summary (
  id uuid primary key default gen_random_uuid(),
  summary_date date not null,
  location_key text not null,
  location_label text not null default 'Rumah',
  dominant_status text not null
    check (dominant_status in ('none', 'drizzle', 'light_rain', 'heavy_rain', 'very_heavy_rain', 'storm')),
  max_status text not null
    check (max_status in ('none', 'drizzle', 'light_rain', 'heavy_rain', 'very_heavy_rain', 'storm')),
  total_rain_mm numeric(7,2) not null default 0,
  max_rain_mm numeric(6,2) not null default 0,
  max_wind_kmh numeric(5,1) not null default 0,
  avg_temp_c numeric(4,1),
  avg_humidity_pct smallint,
  rain_hours_count smallint not null default 0,
  peak_rain_hour_wib smallint,
  dominant_origin_sector text,
  snapshots_count smallint not null default 0,
  summary_note text not null,
  created_at timestamptz not null default now(),
  constraint uq_daily_summary_date_loc unique (summary_date, location_key)
);

create index if not exists idx_daily_summary_loc_date
  on public.daily_summary (location_key, summary_date desc);

-- 4. Langganan Web Push Notification (Multi-device browser/HP pengguna)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Row Level Security (Semua akses tulis dilakukan via Server Route + Service Role Key)
alter table public.user_settings enable row level security;
alter table public.hourly_snapshots enable row level security;
alter table public.daily_summary enable row level security;
alter table public.push_subscriptions enable row level security;

-- Izinkan baca anonim opsional untuk tampilan PWA jika diperlukan (tulis tetap terkunci di server)
drop policy if exists "Allow public read user_settings" on public.user_settings;
create policy "Allow public read user_settings"
  on public.user_settings for select using (true);

drop policy if exists "Allow public read hourly_snapshots" on public.hourly_snapshots;
create policy "Allow public read hourly_snapshots"
  on public.hourly_snapshots for select using (true);

drop policy if exists "Allow public read daily_summary" on public.daily_summary;
create policy "Allow public read daily_summary"
  on public.daily_summary for select using (true);

-- 6. RPC Pembersih Snapshot Lama agar kuota 500 MB Supabase Free Tier selalu aman
-- Menyimpan 7 hari terakhir agar masih bisa di-expand pada tab Riwayat Harian
create or replace function public.cleanup_old_hourly_snapshots(p_retention_days integer default 7)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.hourly_snapshots
  where checked_at < (now() - make_interval(days => greatest(p_retention_days, 2)));

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
