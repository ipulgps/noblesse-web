-- Menghubungkan proyek ke lokasi di CMS Rajendra (kode lokasi, mis. RR4) supaya
-- halaman /site-plan/[slug] bisa menampilkan unit tersedia dari site plan CMS.
-- NULL = proyek tidak punya site plan publik (tombolnya tidak muncul di beranda).

ALTER TABLE projects
  ADD COLUMN cms_kode_lokasi VARCHAR(20) NULL AFTER house_type_id;
