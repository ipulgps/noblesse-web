import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { projects } from '$lib/server/schema';
import { ambilGambarSitePlan } from '$lib/server/kavling-cms';
import type { RequestHandler } from './$types';

/**
 * GET /site-plan/[slug]/gambar → gambar site plan dari CMS, diteruskan lewat
 * website supaya alamat CMS tidak pernah terlihat pengunjung. Halaman memakai
 * ?v=<versi> dari data CMS, jadi gambar boleh di-cache lama.
 */
export const GET: RequestHandler = async ({ params }) => {
	const [project] = await db
		.select({ kode: projects.cmsKodeLokasi })
		.from(projects)
		.where(and(eq(projects.slug, params.slug), eq(projects.isActive, 1)));
	if (!project?.kode) throw error(404, 'Site plan tidak ditemukan.');

	const res = await ambilGambarSitePlan(project.kode);
	if (!res) throw error(404, 'Site plan tidak ditemukan.');

	return new Response(res.body, {
		headers: {
			'Content-Type': res.headers.get('content-type') ?? 'image/png',
			'Cache-Control': 'public, max-age=86400'
		}
	});
};
