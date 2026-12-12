'use server';

import { createAdminClient, getProfile } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { syncProfilesToAnggota } from '@/lib/sync-anggota';

async function requireAdmin() {
  const profile = await getProfile();
  if (!profile || profile.role !== 'admin') {
    return { authorized: false, error: 'Akses ditolak: Hanya Administrator yang berhak mengelola data akun pengguna lain.' };
  }
  return { authorized: true, profile };
}

async function requireAuthenticatedUser() {
  const profile = await getProfile();
  if (!profile) {
    return { authorized: false, error: 'Akses ditolak: Silakan masuk terlebih dahulu.' };
  }
  return { authorized: true, profile };
}

export async function getUsers() {
  const supabase = await createAdminClient();
  // Jalankan sinkronisasi background jika ada profile belum tersinkron
  syncProfilesToAnggota().catch((error) => console.error('Error syncing profiles to anggota:', error));

  const [{ data: profiles, error }, { data: anggotaPhotos }, waResult] = await Promise.all([
    supabase.from('profiles').select('id, nama, username, foto_url, role, bagian_id, created_at, bagian:bagian_id(id, nama)').order('created_at', { ascending: false }),
    // Foto fallback tidak bergantung pada query profiles.
    supabase.from('anggota').select('id, foto_url'),
    // Pertahankan fallback untuk schema lama tanpa membuat query ini blocking.
    (async () => {
      try {
        return await supabase.from('profiles').select('id, nomor_wa');
      } catch {
        return { data: null };
      }
    })(),
  ]);

  if (error) {
    console.error('Error fetching users:', error);
    return [];
  }

  // Ambil foto profil dari tabel anggota jika ada fallback
  const anggotaPhotoMap = new Map<string, string>();
  if (anggotaPhotos) {
    for (const a of anggotaPhotos) {
      if (a.foto_url) anggotaPhotoMap.set(a.id, a.foto_url);
    }
  }

  // Try fetching nomor_wa separately (column mungkin belum ada di DB)
  const waMap = new Map<string, string>();
  const waData = waResult.data;
  if (waData) {
    for (const w of waData) {
      waMap.set(w.id, (w as { id: string; nomor_wa?: string }).nomor_wa || '');
    }
  }

  // Fetch emails from auth.users for each profile
  const { data: authListData } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  const emailMap = new Map<string, string>();
  if (authListData?.users) {
    for (const u of authListData.users) {
      emailMap.set(u.id, u.email || '');
    }
  }

  interface RawProfileJoin {
    id: string;
    nama: string;
    username: string;
    role: string;
    bagian_id: string | null;
    created_at: string;
    foto_url?: string | null;
    bagian?: { id: string; nama: string; slug?: string } | { id: string; nama: string; slug?: string }[] | null;
  }

  // Normalize bagian from array (Supabase FK join) to single object
  const normalized = ((profiles || []) as unknown as RawProfileJoin[]).map((p) => {
    const rawBagian = Array.isArray(p.bagian) ? p.bagian[0] || null : p.bagian || null;
    return {
      id: p.id,
      nama: p.nama,
      username: p.username,
      role: p.role,
      bagian_id: p.bagian_id || null,
      created_at: p.created_at,
      foto_url: p.foto_url || anggotaPhotoMap.get(p.id) || null,
      nomor_wa: waMap.get(p.id) || '',
      email: emailMap.get(p.id) || '',
      bagian: rawBagian ? { id: rawBagian.id, nama: rawBagian.nama, slug: rawBagian.slug || '' } : null,
    };
  });

  return normalized;
}

interface RawLoginHistoryRow {
  id: string;
  user_id: string;
  logged_in_at: string;
  logged_out_at?: string | null;
  profiles?: {
    nama?: string;
    username?: string;
    role?: string;
    foto_url?: string | null;
    last_seen_at?: string | null;
    bagian?: { nama?: string } | { nama?: string }[] | null;
  } | {
    nama?: string;
    username?: string;
    role?: string;
    foto_url?: string | null;
    last_seen_at?: string | null;
    bagian?: { nama?: string } | { nama?: string }[] | null;
  }[] | null;
}

export async function getLoginHistory(limit = 7) {
  const authCheck = await requireAuthenticatedUser();
  if (!authCheck.authorized) return [];

  try {
    const supabase = await createAdminClient();
    const effectiveLimit = Math.min(Math.max(limit, 1), 50);

    const fetchBatchLimit = Math.min(Math.max(effectiveLimit * 10, 50), 200);

    let rows: RawLoginHistoryRow[] | null = null;
    const [fullResult, { data: authUsers }] = await Promise.all([
      supabase
        .from('login_history')
        .select('id, user_id, logged_in_at, logged_out_at, profiles:user_id(nama, username, role, foto_url, last_seen_at, bagian:bagian_id(nama))')
        .order('logged_in_at', { ascending: false })
        .limit(fetchBatchLimit),
      supabase.auth.admin.listUsers({ perPage: 1000 }),
    ]);

    if (fullResult.error) {
      // Fallback query jika kolom logged_out_at / last_seen_at belum dimigrasi di database
      console.warn('Fallback login_history query tanpa kolom logout:', fullResult.error.message);
      const { data: fallbackRows, error: fallbackError } = await supabase
        .from('login_history')
        .select('id, user_id, logged_in_at, profiles:user_id(nama, username, role, foto_url, bagian:bagian_id(nama))')
        .order('logged_in_at', { ascending: false })
        .limit(fetchBatchLimit);

      if (fallbackError || !fallbackRows) {
        console.error('Error fetching login history:', fallbackError);
        return [];
      }
      rows = fallbackRows as RawLoginHistoryRow[];
    } else {
      rows = fullResult.data as RawLoginHistoryRow[];
    }

    if (!rows) return [];

    // Deduplikasi berdasarkan user_id (ambil 1 baris login paling baru per user)
    const uniqueUserRows: RawLoginHistoryRow[] = [];
    const seenUserIds = new Set<string>();

    for (const row of rows) {
      if (row.user_id && !seenUserIds.has(row.user_id)) {
        seenUserIds.add(row.user_id);
        uniqueUserRows.push(row);
        if (uniqueUserRows.length >= effectiveLimit) {
          break;
        }
      }
    }

    const emailMap = new Map((authUsers?.users || []).map((user) => [user.id, user.email || '']));
    return uniqueUserRows.map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      const bagian = Array.isArray(profile?.bagian) ? profile.bagian[0] : profile?.bagian;
      return {
        id: row.id,
        userId: row.user_id,
        loggedInAt: row.logged_in_at,
        loggedOutAt: row.logged_out_at || null,
        lastSeenAt: profile?.last_seen_at || null,
        nama: profile?.nama || 'Pengguna',
        username: profile?.username || '—',
        email: emailMap.get(row.user_id) || '',
        role: (profile?.role as 'anggota' | 'admin' | 'ketua') || 'anggota',
        fotoUrl: profile?.foto_url || null,
        bagianNama: bagian?.nama || null,
      };
    });
  } catch (error) {
    console.error('Error loading login history:', error);
    return [];
  }
}

export async function createUser(formData: FormData) {
  const authCheck = await requireAdmin();
  if (!authCheck.authorized) {
    return { error: authCheck.error };
  }

  const email = (formData.get('email') as string)?.trim();
  const password = formData.get('password') as string;
  const nama = (formData.get('nama') as string)?.trim();
  const role = formData.get('role') as string;
  const bagian_id = (formData.get('bagian_id') as string)?.trim() || null;
  const nomor_wa = (formData.get('nomor_wa') as string)?.trim() || '';
  const kontak = (formData.get('kontak') as string)?.trim() || '-';
  const rt_rw = (formData.get('rt_rw') as string)?.trim() || 'RT 07 / RW 07';
  const jabatanInput = (formData.get('jabatan') as string)?.trim();
  const jabatan = jabatanInput || (role === 'ketua' ? 'Ketua' : role === 'admin' ? 'Administrator' : 'Anggota');

  if (!email || !password || !nama || !role) {
    return { error: 'Nama, email, password, dan role wajib diisi.' };
  }

  try {
    const supabase = await createAdminClient();

    // 1. Create user in auth.users
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        nama,
      },
    });

    if (authError || !authData.user) {
      return { error: authError?.message || 'Gagal membuat akun auth.' };
    }

    const userId = authData.user.id;

    // 2. Update profile with role and bagian_id
    const { error: profileError } = await supabase
      .from('profiles')
      .update({
        role: role,
        bagian_id: bagian_id || null,
        nomor_wa,
      })
      .eq('id', userId);

    if (profileError) {
      return { error: 'Akun auth dibuat, tetapi gagal mengupdate role/bagian: ' + profileError.message };
    }

    // 3. Otomatis sinkronisasi ke tabel anggota agar langsung tertera di tabel anggota & profil
    await syncProfilesToAnggota();
    await supabase.from('anggota').update({ kontak, rt_rw, jabatan }).eq('id', userId);

    revalidatePath('/pengguna');
    revalidatePath('/profil');
    revalidatePath('/anggota');
    revalidatePath('/struktur');
    revalidatePath('/dashboard');
    revalidatePath('/');

    return { success: true };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Terjadi kesalahan internal.';
    return { error: errorMsg };
  }
}

export async function updateUser(userId: string, formData: FormData) {
  const authCheck = await requireAdmin();
  if (!authCheck.authorized) {
    return { error: authCheck.error };
  }

  const nama = (formData.get('nama') as string)?.trim();
  const username = (formData.get('username') as string)?.trim();
  const email = (formData.get('email') as string)?.trim();
  const nomor_wa = (formData.get('nomor_wa') as string)?.trim();
  const role = formData.get('role') as string;
  const bagian_id = (formData.get('bagian_id') as string)?.trim() || null;
  const kontak = (formData.get('kontak') as string)?.trim();
  const rt_rw = (formData.get('rt_rw') as string)?.trim();
  const jabatan = (formData.get('jabatan') as string)?.trim();
  const newPassword = (formData.get('newPassword') as string) || '';

  if (newPassword && newPassword.length < 6) {
    return { error: 'Password baru minimal 6 karakter.' };
  }

  try {
    const supabase = await createAdminClient();

    // Update email dan/atau password via auth admin API bila diisi
    if (email || newPassword) {
      const { error: authError } = await supabase.auth.admin.updateUserById(userId, {
        ...(email ? { email } : {}),
        ...(newPassword ? { password: newPassword } : {}),
      });
      if (authError) {
        return { error: 'Gagal mengupdate akun: ' + authError.message };
      }
    }

    const profileUpdate: Record<string, string | null> = {
      role: role,
      bagian_id: bagian_id || null,
    };
    if (nama) profileUpdate.nama = nama;
    if (username) profileUpdate.username = username;
    if (nomor_wa !== undefined && nomor_wa !== null) profileUpdate.nomor_wa = nomor_wa;

    let { error } = await supabase.from('profiles').update(profileUpdate).eq('id', userId);

    if (error && error.message?.includes('nomor_wa')) {
      delete profileUpdate.nomor_wa;
      const retry = await supabase.from('profiles').update(profileUpdate).eq('id', userId);
      error = retry.error;
    }

    if (error) {
      return { error: error.message };
    }

    // Sinkronkan ke tabel anggota
    const anggotaUpdate: Record<string, string | null> = {
      bagian_id: bagian_id || null,
    };
    if (nama) anggotaUpdate.nama = nama;
    if (jabatan) anggotaUpdate.jabatan = jabatan;
    if (kontak || nomor_wa) anggotaUpdate.kontak = kontak || nomor_wa;
    if (rt_rw) anggotaUpdate.rt_rw = rt_rw;

    await supabase.from('anggota').update(anggotaUpdate).eq('id', userId);
    await syncProfilesToAnggota();

    revalidatePath('/pengguna');
    revalidatePath('/profil');
    revalidatePath('/anggota');
    revalidatePath('/struktur');
    revalidatePath('/dashboard');
    revalidatePath('/');

    return { success: true };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Terjadi kesalahan internal.';
    return { error: errorMsg };
  }
}

export async function deleteUser(userId: string) {
  const authCheck = await requireAdmin();
  if (!authCheck.authorized) {
    return { error: authCheck.error };
  }

  try {
    const supabase = await createAdminClient();

    // Hapus juga dari tabel anggota
    await supabase.from('anggota').delete().eq('id', userId);

    // Deleting from auth.users will cascade to public.profiles due to FK ON DELETE CASCADE
    const { error } = await supabase.auth.admin.deleteUser(userId);

    if (error) {
      return { error: error.message };
    }

    revalidatePath('/pengguna');
    revalidatePath('/profil');
    revalidatePath('/anggota');
    revalidatePath('/struktur');
    revalidatePath('/dashboard');
    revalidatePath('/');

    return { success: true };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Terjadi kesalahan internal.';
    return { error: errorMsg };
  }
}
