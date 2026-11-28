import { env } from '$env/dynamic/private';

/**
 * Site plan & ketersediaan unit dari CMS Rajendra. CMS dan website ada di server
 * yang sama, jadi diambil lewat 127.0.0.1 (RAJENDRA_CMS_URL); rute /publik/ di CMS
 * ditutup dari internet oleh nginx. CMS sudah menyaring datanya: hanya blok,
 * nomor, tipe, tersedia/tidak, dan posisi petak — tanpa data buyer.
 *
 * Hasil disimpan 60 detik di memori supaya ramai pengunjung tidak membebani CMS.
 * Kalau CMS tidak bisa dihubungi, hasilnya null dan halaman menampilkan pesan
 * cadangan, bukan error.
 */

export type Titik = [number, number];
export type UnitCms = { blok: string; nomor: string; tipe: string; tersedia: boolean; peta: Titik[] | null };
export type SitePlanCms = { lokasi: string; versi: string; kavling: UnitCms[] };

const SIMPAN_MS = 60_000;
const BATAS_WAKTU_MS = 3_000;
const cache = new Map<string, { kapan: number; data: SitePlanCms | null }>();

function alamat(kode: string, akhiran = ''): string | null {
	const dasar = env.RAJENDRA_CMS_URL?.replace(/\/+$/, '');
	return dasar ? `${dasar}/publik/kavling/${encodeURIComponent(kode)}${akhiran}` : null;
}

export async function ambilSitePlan(kode: string): Promise<SitePlanCms | null> {
	const simpan = cache.get(kode);
	if (simpan && Date.now() - simpan.kapan < SIMPAN_MS) return simpan.data;

	const url = alamat(kode);
	if (!url) return null;
	let data: SitePlanCms | null = null;
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(BATAS_WAKTU_MS) });
		if (res.ok) data = (await res.json()) as SitePlanCms;
		// 404 (lokasi belum dinyalakan di CMS) ikut disimpan: sama-sama "tidak ada".
		else if (res.status !== 404) throw new Error(`CMS menjawab ${res.status}`);
	} catch (e) {
		console.error('[site-plan] gagal mengambil data CMS', kode, e instanceof Error ? e.message : e);
		return simpan?.data ?? null; // pakai data lama bila ada, jangan disimpan ulang
	}
	cache.set(kode, { kapan: Date.now(), data });
	return data;
}

/** Gambar site plan dari CMS (diteruskan apa adanya oleh rute /site-plan/[slug]/gambar). */
export async function ambilGambarSitePlan(kode: string): Promise<Response | null> {
	const url = alamat(kode, '/gambar');
	if (!url) return null;
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
		return res.ok ? res : null;
	} catch (e) {
		console.error('[site-plan] gagal mengambil gambar CMS', kode, e instanceof Error ? e.message : e);
		return null;
	}
}
