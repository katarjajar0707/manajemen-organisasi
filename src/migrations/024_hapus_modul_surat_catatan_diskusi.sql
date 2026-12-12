-- 024_hapus_modul_surat_catatan_diskusi.sql
-- Halaman /surat, /catatan, dan /diskusi dihapus dari aplikasi.
--
-- DESTRUKTIF: menghapus seluruh data di public.catatan dan public.template_surat.
-- Cadangkan dulu bila datanya masih diperlukan.
--
-- TIDAK dihapus: public.diskusi, public.diskusi_balasan, public.diskusi_mention.
-- Tabel diskusi (tipe 'catatan_umum') masih dipakai fitur publik Aspirasi Warga.

-- 1. Trigger notifikasi untuk diskusi: halaman /diskusi sudah tidak ada, jadi
--    notifikasinya akan mengarah ke 404. (Trigger catatan & template_surat ikut
--    terhapus bersama tabelnya.)
DROP TRIGGER IF EXISTS notifikasi_diskusi_insert ON public.diskusi;

-- 2. Notifikasi lama yang menautkan ke halaman yang sudah dihapus.
DELETE FROM public.notifikasi
WHERE tipe IN ('diskusi', 'catatan', 'surat');

-- 3. Hapus tabel. Sengaja tanpa CASCADE: bila ada objek lain yang masih
--    bergantung (mis. foreign key), migrasi gagal dan tidak menghapus apa pun.
--    Policy RLS, trigger, dan index milik tabel ikut terhapus.
DROP TABLE IF EXISTS public.catatan;
DROP TABLE IF EXISTS public.template_surat;
