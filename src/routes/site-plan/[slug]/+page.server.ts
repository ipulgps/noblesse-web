import { error } from '@sveltejs/kit';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { projects, siteSettings } from '$lib/server/schema';
import { ambilSitePlan } from '$lib/server/kavling-cms';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const [project] = await db
		.select({ name: projects.name, slug: projects.slug, location: projects.location, kode: projects.cmsKodeLokasi })
		.from(projects)
		.where(and(eq(projects.slug, params.slug), eq(projects.isActive, 1)));
	if (!project?.kode) throw error(404, 'Site plan proyek ini tidak ditemukan.');

	const [sitePlan, settingRows] = await Promise.all([
		ambilSitePlan(project.kode),
		db.select().from(siteSettings).where(inArray(siteSettings.key, ['wa_number', 'wa_display']))
	]);
	const s = Object.fromEntries(settingRows.map((r) => [r.key, r.value ?? '']));

	return {
		project: { name: project.name, slug: project.slug, location: project.location },
		// Hanya unit yang sudah dipetakan yang bisa digambar; sisanya tidak dikirim ke browser.
		sitePlan: sitePlan
			? {
					versi: sitePlan.versi,
					unit: sitePlan.kavling.filter((u) => u.peta && u.peta.length === 4)
				}
			: null,
		wa: { nomor: (s.wa_number || '62813544126').replace(/\D/g, ''), tampil: s.wa_display || '' }
	};
};
