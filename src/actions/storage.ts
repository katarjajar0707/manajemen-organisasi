'use server';

import { createClient, createAdminClient } from '@/lib/supabase/server';

/**
 * Memastikan bucket 'lampiran' sudah dibuat di Supabase Storage.
 * Jika belum ada, fungsi ini akan membuatnya secara otomatis menggunakan Service Role (Admin).
 */
async function ensureLampiranBucket(supabaseAdmin: Awaited<ReturnType<typeof createAdminClient>>) {
  try {
    const { data: bucket, error } = await supabaseAdmin.storage.getBucket('lampiran');
    if (error || !bucket) {
      const { error: createError } = await supabaseAdmin.storage.createBucket('lampiran', {
        public: true,
        fileSizeLimit: 10485760, // 10MB limit
      });
      if (createError && !createError.message?.toLowerCase().includes('already exists')) {
        console.warn("Peringatan saat membuat bucket 'lampiran':", createError.message);
      }
    }
  } catch (err) {
    console.warn("Gagal memeriksa atau membuat bucket 'lampiran':", err);
  }
}

export async function uploadLampiran(file: File, folder: string = 'umum'): Promise<{ url?: string; error?: string }> {
  try {
    if (!file) {
      return { error: 'File tidak ditemukan.' };
    }

    const supabase = await createClient();

    // Pastikan user sudah login
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return { error: 'Anda harus login untuk mengunggah file.' };
    }

    const adminSupabase = await createAdminClient();

    // Pastikan bucket sudah tersedia
    await ensureLampiranBucket(adminSupabase);

    // Generate unique filename
    const fileExt = file.name.split('.').pop();
    const cleanFileName = file.name
      .replace(/\.[^/.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .slice(0, 30);
    const uniqueId = `${Math.random().toString(36).substring(2, 9)}_${Date.now()}`;
    const fileName = `${cleanFileName}_${uniqueId}.${fileExt}`;
    const filePath = `${folder}/${fileName}`;

    // Upload menggunakan admin client agar terhindar dari kendala RLS storage
    const { error } = await adminSupabase.storage.from('lampiran').upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
    });

    if (error) {
      console.error('Supabase storage error:', error);
      return { error: `Gagal upload lampiran: ${error.message}` };
    }

    // Dapatkan URL publik
    const {
      data: { publicUrl },
    } = adminSupabase.storage.from('lampiran').getPublicUrl(filePath);

    return { url: publicUrl };
  } catch (err: unknown) {
    console.error('Upload error:', err);
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan internal saat mengunggah file.';
    return { error: message };
  }
}

export async function deleteLampiranByUrl(url: string | null | undefined): Promise<{ error?: string }> {
  if (!url) return {};

  const marker = '/storage/v1/object/public/lampiran/';
  const markerIndex = url.indexOf(marker);
  if (markerIndex === -1) return {};

  const filePath = decodeURIComponent(url.slice(markerIndex + marker.length).split('?')[0]);
  if (!filePath) return {};

  try {
    const adminSupabase = await createAdminClient();
    const { error } = await adminSupabase.storage.from('lampiran').remove([filePath]);
    return error ? { error: error.message } : {};
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Gagal menghapus lampiran lama.' };
  }
}

const AVATAR_BUCKET = 'avatar';

/**
 * Upload foto profil ke bucket 'avatar' pada folder milik user (<userId>/<timestamp>.<ext>).
 * Bucket dibuat lewat migrasi 025_bucket_avatar.sql.
 */
export async function uploadAvatar(file: File, userId: string): Promise<{ url?: string; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== userId) {
      return { error: 'Anda harus login untuk mengunggah foto profil.' };
    }

    const fileExt = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const filePath = `${userId}/${Date.now()}.${fileExt}`;

    const adminSupabase = await createAdminClient();
    const { error } = await adminSupabase.storage.from(AVATAR_BUCKET).upload(filePath, file, {
      cacheControl: '3600',
      contentType: file.type || undefined,
      upsert: false,
    });
    if (error) {
      console.error('Supabase storage error (avatar):', error);
      return { error: `Gagal upload foto profil: ${error.message}` };
    }

    const {
      data: { publicUrl },
    } = adminSupabase.storage.from(AVATAR_BUCKET).getPublicUrl(filePath);
    return { url: publicUrl };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Terjadi kesalahan internal saat mengunggah foto profil.' };
  }
}

/**
 * Hapus foto profil lama berdasarkan URL publiknya. URL lama yang masih berada
 * di bucket 'lampiran' diteruskan ke deleteLampiranByUrl.
 */
export async function deleteAvatarByUrl(url: string | null | undefined): Promise<{ error?: string }> {
  if (!url) return {};

  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const markerIndex = url.indexOf(marker);
  if (markerIndex === -1) return deleteLampiranByUrl(url);

  const filePath = decodeURIComponent(url.slice(markerIndex + marker.length).split('?')[0]);
  if (!filePath) return {};

  try {
    const adminSupabase = await createAdminClient();
    const { error } = await adminSupabase.storage.from(AVATAR_BUCKET).remove([filePath]);
    return error ? { error: error.message } : {};
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Gagal menghapus foto profil lama.' };
  }
}
