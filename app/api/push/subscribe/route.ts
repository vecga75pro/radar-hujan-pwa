import { NextRequest, NextResponse } from 'next/server';
import webpush from 'web-push';
import { isWebPushConfigured } from '@/lib/push';
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

interface PushSubscriptionPayload {
  endpoint?: string;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase belum dikonfigurasi.' },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as PushSubscriptionPayload;
    const endpoint = body.endpoint?.trim();
    const p256dh = body.keys?.p256dh?.trim();
    const auth = body.keys?.auth?.trim();

    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json(
        { error: 'Payload PushSubscription tidak lengkap.' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const userAgent = request.headers.get('user-agent') ?? null;
    const nowIso = new Date().toISOString();

    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        endpoint,
        p256dh,
        auth,
        user_agent: userAgent,
        active: true,
        updated_at: nowIso,
      },
      { onConflict: 'endpoint' }
    );

    if (error) {
      throw new Error(error.message);
    }

    // Kirim notifikasi konfirmasi selamat datang jika VAPID siap
    if (isWebPushConfigured()) {
      try {
        webpush.setVapidDetails(
          process.env.VAPID_SUBJECT!,
          process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
          process.env.VAPID_PRIVATE_KEY!
        );
        await webpush.sendNotification(
          { endpoint, keys: { p256dh, auth } },
          JSON.stringify({
            title: 'Radar Hujan 30 km Aktif',
            body: 'Notifikasi peringatan dini hujan untuk koordinat terkunci Anda berhasil diaktifkan.',
            status: 'none',
            url: '/',
            timestamp: Date.now(),
          }),
          { TTL: 300 }
        );
      } catch {
        // Abaikan bila push sambutan gagal terkirim
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menyimpan langganan notifikasi';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  try {
    const body = (await request.json()) as { endpoint?: string };
    if (!body.endpoint) {
      return NextResponse.json({ error: 'Endpoint wajib diisi.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    await supabase
      .from('push_subscriptions')
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq('endpoint', body.endpoint);

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menonaktifkan notifikasi';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
