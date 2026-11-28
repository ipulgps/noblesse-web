<script lang="ts">
	import { onMount } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { quartOut } from 'svelte/easing';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type Titik = [number, number];
	type Unit = {
		id: string;
		blok: string;
		nomor: string;
		kode: string;
		tipe: string;
		tersedia: boolean;
		peta: Titik[];
		c: Titik;
		font: number;
	};

	const jarak = (a: Titik, b: Titik) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	const pusat = (p: Titik[]): Titik => [(p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4];
	const nomorTampil = (n: string) => (/^\d$/.test(n) ? `0${n}` : n);

	// Unit dari CMS (sudah tersaring: blok, nomor, tipe, tersedia, posisi).
	const units = $derived.by<Unit[]>(() =>
		(data.sitePlan?.unit ?? []).map((u) => {
			const peta = u.peta as Titik[];
			const s1 = jarak(peta[0], peta[1]);
			const s2 = jarak(peta[0], peta[3]);
			return {
				id: `${u.blok}-${u.nomor}`,
				blok: u.blok,
				nomor: u.nomor,
				kode: `${u.blok}${nomorTampil(u.nomor)}`,
				tipe: u.tipe,
				tersedia: u.tersedia,
				peta,
				c: pusat(peta),
				font: Math.min(Math.min(s1, s2) * 0.36, Math.max(s1, s2) * 0.2)
			};
		})
	);
	const adaPeta = $derived(units.length > 0);
	const byId = $derived(new Map(units.map((u) => [u.id, u])));
	const daftarBlok = $derived([...new Set(units.map((u) => u.blok))]);
	const daftarTipe = $derived([...new Set(units.map((u) => u.tipe))].sort());

	let tipe = $state<string | null>(null);
	let blok = $state<string | null>(null);
	let pilihId = $state<string | null>(null);
	let mode = $state<'malam' | 'siang'>('malam');
	let mulai = $state(false);
	let petunjukHilang = $state(false);

	const sesuaiTipe = $derived(units.filter((u) => !tipe || u.tipe === tipe));
	const cocok = (u: Unit) => (!tipe || u.tipe === tipe) && (!blok || u.blok === blok);
	const saring = $derived(!!(tipe || blok));
	const pilihan = $derived(pilihId ? (byId.get(pilihId) ?? null) : null);

	// --- angka berjalan ---
	const nAda = new Tween(0, { duration: 1400, easing: quartOut });
	const nTotal = new Tween(0, { duration: 1400, easing: quartOut });
	const nBlok = new Tween(0, { duration: 900, easing: quartOut });
	$effect(() => {
		if (!mulai) return;
		nAda.target = sesuaiTipe.filter((u) => u.tersedia).length;
		nTotal.target = sesuaiTipe.length;
		nBlok.target = new Set(sesuaiTipe.map((u) => u.blok)).size;
	});

	const perBlok = $derived(
		daftarBlok.map((b) => {
			const isi = sesuaiTipe.filter((u) => u.blok === b);
			const ada = isi.filter((u) => u.tersedia);
			return { blok: b, total: isi.length, ada };
		})
	);
	const jumlahAda = (t: string | null) => units.filter((u) => u.tersedia && (!t || u.tipe === t)).length;

	// --- gambar & kamera ---
	let vp = $state<HTMLDivElement>();
	let img = $state<HTMLImageElement>();
	let ukuran = $state<{ w: number; h: number } | null>(null);
	let view = $state({ s: 1, tx: 0, ty: 0 });
	let terbang = $state(false);
	let menggeser = $state(false);
	let disentuh = false;

	const kotakUnit = $derived.by(() => {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const u of units) for (const [x, y] of u.peta) {
			x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
		}
		return { x0, y0, x1, y1 };
	});
	// Satuan ukuran di koordinat gambar (gambar beresolusi tinggi butuh garis/arsir lebih besar).
	const sat = $derived(ukuran ? Math.max(ukuran.w, ukuran.h) / 1000 : 1);

	function batas(s: number) {
		if (!vp || !ukuran) return s;
		return Math.max(Math.min(vp.clientWidth / ukuran.w, vp.clientHeight / ukuran.h) * 0.8, Math.min(8, s));
	}
	function pasKotak(x0: number, y0: number, x1: number, y1: number, anim: boolean, maks = 8) {
		if (!vp) return;
		const p = vp.clientWidth < 500 ? 14 : 36;
		const s = batas(Math.min(maks, (vp.clientWidth - p * 2) / (x1 - x0), (vp.clientHeight - p * 2) / (y1 - y0)));
		terbang = anim;
		view = { s, tx: vp.clientWidth / 2 - ((x0 + x1) / 2) * s, ty: vp.clientHeight / 2 - ((y0 + y1) / 2) * s };
	}
	function lihatSemua(anim: boolean) {
		const k = kotakUnit;
		const m = Math.max(k.x1 - k.x0, k.y1 - k.y0) * 0.05;
		pasKotak(k.x0 - m, k.y0 - m, k.x1 + m, k.y1 + m, anim);
	}
	function terbangKe(list: Unit[], maks: number, faktor: number) {
		if (!list.length) return;
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const u of list) for (const [x, y] of u.peta) {
			x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
		}
		const m = Math.max(x1 - x0, y1 - y0, 30 * sat) * faktor;
		disentuh = true;
		pasKotak(x0 - m, y0 - m, x1 + m, y1 + m, true, maks);
	}
	function zoomDi(f: number, cx: number, cy: number, anim: boolean) {
		disentuh = true;
		const s = batas(view.s * f);
		const ix = (cx - view.tx) / view.s;
		const iy = (cy - view.ty) / view.s;
		terbang = anim;
		view = { s, tx: cx - ix * s, ty: cy - iy * s };
	}
	const zoomTengah = (f: number) => vp && zoomDi(f, vp.clientWidth / 2, vp.clientHeight / 2, true);

	function gambarSiap() {
		if (!img?.naturalWidth) return;
		ukuran = { w: img.naturalWidth, h: img.naturalHeight };
		requestAnimationFrame(() => {
			lihatSemua(false);
			mulai = true;
		});
	}
	$effect(() => {
		if (img?.complete && img.naturalWidth && !ukuran) gambarSiap();
	});
	$effect(() => {
		const el = vp;
		if (!el) return;
		let w = 0;
		let h = 0;
		const ro = new ResizeObserver(() => {
			if (Math.abs(el.clientWidth - w) < 2 && Math.abs(el.clientHeight - h) < 2) return;
			w = el.clientWidth;
			h = el.clientHeight;
			if (!ukuran) return;
			if (pilihan) terbangKe([pilihan], 3.2, 1.6);
			else if (!disentuh) lihatSemua(false);
		});
		ro.observe(el);
		const roda = (e: WheelEvent) => {
			e.preventDefault();
			const r = el.getBoundingClientRect();
			zoomDi(Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top, false);
		};
		el.addEventListener('wheel', roda, { passive: false });
		return () => {
			ro.disconnect();
			el.removeEventListener('wheel', roda);
		};
	});

	// Urutan menyala: dari tengah kawasan ke tepi.
	const jedaNyala = $derived.by(() => {
		const k = kotakUnit;
		const tengah: Titik = [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2];
		const jauh = Math.max(...units.map((u) => jarak(u.c, tengah)), 1);
		return new Map(units.map((u, i) => [u.id, { d: 0.3 + (jarak(u.c, tengah) / jauh) * 1.4, n: ((i * 37) % 40) / 10 }]));
	});

	// --- pilih unit ---
	let efekKe = $state(0);
	function pilih(id: string, kamera = true) {
		const u = byId.get(id);
		if (!u) return;
		if (pilihId !== id) {
			bukaForm = false;
			galatForm = '';
		}
		pilihId = id;
		petunjukHilang = true;
		efekKe++;
		if (kamera) terbangKe([u], window.innerWidth <= 980 ? 2.6 : 3.2, 1.6);
	}
	function lepas() {
		pilihId = null;
	}
	function pilihBlok(b: string) {
		blok = blok === b ? null : b;
		petunjukHilang = true;
		if (blok) terbangKe(units.filter((u) => u.blok === blok), 2.6, 0.12);
		else {
			disentuh = false;
			lihatSemua(true);
		}
	}
	function terdekat(u: Unit, n = 4) {
		return units
			.filter((x) => x.tersedia && x.id !== u.id && (!tipe || x.tipe === tipe))
			.map((x) => ({ x, d: jarak(x.c, u.c) }))
			.sort((a, b) => a.d - b.d)
			.slice(0, n)
			.map(({ x }) => x);
	}
	const pesanWA = (u: Unit) =>
		`Halo Noblesse Property, saya tertarik dengan unit Blok ${u.blok} No. ${nomorTampil(u.nomor)} (${u.tipe}) di ${data.project.name}. Apakah unit ini masih tersedia?`;
	const linkWA = (teks: string) => `https://wa.me/${data.wa.nomor}?text=${encodeURIComponent(teks)}`;

	// --- "Minta dihubungi": opsional, untuk pengunjung yang lebih suka ditelepon/di-chat duluan.
	// Tercatat sebagai lead (sumber: site plan) lengkap dengan unit yang dipilih.
	let bukaForm = $state(false);
	let formNama = $state('');
	let formWa = $state('');
	let formJebakan = $state('');
	let mengirim = $state(false);
	let galatForm = $state('');
	let terkirim = $state<{ id: string; nama: string } | null>(null);
	async function mintaDihubungi(e: SubmitEvent, u: Unit) {
		e.preventDefault();
		if (mengirim) return;
		galatForm = '';
		mengirim = true;
		try {
			const res = await fetch('/api/leads', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					name: formNama,
					whatsapp: formWa,
					interestedType: `${data.project.name} · Blok ${u.blok} No. ${nomorTampil(u.nomor)} (${u.tipe})`,
					message: `Minta dihubungi dari halaman site plan untuk unit ${u.kode}.`,
					source: 'site_plan',
					website: formJebakan
				})
			});
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(body.message || 'Gagal mengirim. Coba lagi.');
			}
			terkirim = { id: u.id, nama: formNama.trim() };
			formNama = '';
			formWa = '';
			bukaForm = false;
		} catch (err) {
			galatForm = err instanceof Error ? err.message : 'Gagal mengirim. Coba lagi.';
		} finally {
			mengirim = false;
		}
	}
	const waUmum = $derived(linkWA(`Halo Noblesse Property, saya ingin bertanya tentang unit di ${data.project.name}.`));

	// --- cari ---
	let cari = $state('');
	let pesanCari = $state('');
	let tCari: ReturnType<typeof setTimeout>;
	function ketikCari() {
		clearTimeout(tCari);
		pesanCari = '';
		const q = cari.trim().toLowerCase();
		if (!q) return;
		tCari = setTimeout(() => {
			let m = q.match(/^(?:blok\s*)?([a-z]+)\s*[-.\s]?\s*(?:no\.?\s*|nomor\s*)?0*(\d+[a-z]?)$/);
			if (m) {
				const u = units.find((x) => x.blok.toLowerCase() === m![1] && x.nomor.toLowerCase().replace(/^0+(?=\d)/, '') === m![2]);
				if (u) {
					pilih(u.id);
					pesanCari = u.tersedia ? `${u.kode} masih tersedia` : `${u.kode} sudah tidak tersedia`;
				} else pesanCari = `Unit ${m[1].toUpperCase()}${m[2]} tidak ada di site plan ini`;
				return;
			}
			m = q.match(/^(?:blok\s*)?([a-z0-9]+)$/);
			const b = m && daftarBlok.find((x) => x.toLowerCase() === m![1]);
			if (b) {
				if (blok !== b) pilihBlok(b);
				return;
			}
			pesanCari = 'Ketik blok dan nomor, mis. I15';
		}, 380);
	}

	// --- geser, cubit, klik, hover ---
	const pointer = new Map<number, Titik>();
	type Gerak =
		| { mode: 'geser'; x0: number; y0: number; tx0: number; ty0: number; pindah: boolean; id: string | null }
		| { mode: 'cubit'; d0: number; s0: number; m0: Titik; tx0: number; ty0: number };
	let gerak: Gerak | null = null;
	let hover = $state<{ x: number; y: number; u: Unit } | null>(null);
	let sorot = $state<Titik>([-999, -999]);

	const idDari = (t: EventTarget | null) => (t as Element | null)?.closest?.('[data-id]')?.getAttribute('data-id') ?? null;

	function pointerDown(e: PointerEvent) {
		if (!vp || (e.pointerType === 'mouse' && e.button !== 0)) return;
		pointer.set(e.pointerId, [e.clientX, e.clientY]);
		vp.setPointerCapture(e.pointerId);
		hover = null;
		if (pointer.size === 2) {
			const [a, b] = [...pointer.values()];
			const r = vp.getBoundingClientRect();
			disentuh = true;
			gerak = { mode: 'cubit', d0: jarak(a, b), s0: view.s, m0: [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top], tx0: view.tx, ty0: view.ty };
			return;
		}
		gerak = { mode: 'geser', x0: e.clientX, y0: e.clientY, tx0: view.tx, ty0: view.ty, pindah: false, id: idDari(e.target) };
	}
	function pointerMove(e: PointerEvent) {
		if (!vp) return;
		const r = vp.getBoundingClientRect();
		sorot = [e.clientX - r.left, e.clientY - r.top];
		if (!pointer.has(e.pointerId)) {
			if (e.pointerType === 'mouse') {
				const id = idDari(e.target);
				const u = id ? byId.get(id) : undefined;
				hover = u ? { x: e.clientX, y: e.clientY, u } : null;
			}
			return;
		}
		pointer.set(e.pointerId, [e.clientX, e.clientY]);
		if (gerak?.mode === 'cubit' && pointer.size === 2) {
			const [a, b] = [...pointer.values()];
			const m: Titik = [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top];
			const s = batas(gerak.s0 * (jarak(a, b) / gerak.d0));
			const ix = (gerak.m0[0] - gerak.tx0) / gerak.s0;
			const iy = (gerak.m0[1] - gerak.ty0) / gerak.s0;
			terbang = false;
			view = { s, tx: m[0] - ix * s, ty: m[1] - iy * s };
		} else if (gerak?.mode === 'geser') {
			const dx = e.clientX - gerak.x0;
			const dy = e.clientY - gerak.y0;
			if (!gerak.pindah && Math.hypot(dx, dy) > 5) {
				gerak.pindah = true;
				menggeser = true;
				disentuh = true;
				petunjukHilang = true;
			}
			if (gerak.pindah) {
				terbang = false;
				view = { s: view.s, tx: gerak.tx0 + dx, ty: gerak.ty0 + dy };
			}
		}
	}
	function pointerUp(e: PointerEvent) {
		if (!pointer.has(e.pointerId)) return;
		pointer.delete(e.pointerId);
		menggeser = false;
		const g = gerak;
		if (pointer.size === 0) gerak = null;
		if (!g || g.mode !== 'geser' || g.pindah || e.type === 'pointercancel') return;
		if (g.id) pilih(g.id);
		else if (pilihId) lepas();
	}

	let sempit = $state(false);
	onMount(() => {
		const mq = window.matchMedia('(max-width: 980px)');
		sempit = mq.matches;
		const ubah = () => (sempit = mq.matches);
		mq.addEventListener('change', ubah);
		return () => mq.removeEventListener('change', ubah);
	});

	const titik = (p: Titik[]) => p.map(([x, y]) => `${x},${y}`).join(' ');
	const KELILING = 2 * Math.PI * 15;
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && pilihId && lepas()} />

<svelte:head>
	<title>Site Plan {data.project.name} — Noblesse Property</title>
	<meta
		name="description"
		content="Lihat unit yang masih tersedia di {data.project.name}, {data.project.location}, langsung dari site plan. Pilih unit dan tanyakan lewat WhatsApp."
	/>
	<meta property="og:title" content="Site Plan {data.project.name} — Noblesse Property" />
	<meta property="og:description" content="Pilih kavling yang masih tersedia langsung dari site plan." />
</svelte:head>

<div class="sp">
	<div class="wrap">
		<a class="kembali" href="/#projects">← Kembali ke beranda</a>

		<header class="kepala">
			<div>
				<div class="eyebrow">Site Plan · {data.project.name}</div>
				<h1>Pilih kavling <em>impian Anda</em> langsung dari denah</h1>
				<p class="lead">
					Unit yang menyala emas masih tersedia. Klik untuk melihat tipenya dan tanyakan langsung ke tim kami lewat
					WhatsApp.
				</p>
			</div>
			{#if adaPeta}
				<div>
					<div class="angka">
						<div><span class="n emas">{Math.round(nAda.current)}</span><span class="l">unit tersedia</span></div>
						<div><span class="n">{Math.round(nTotal.current)}</span><span class="l">total unit</span></div>
						<div><span class="n">{Math.round(nBlok.current)}</span><span class="l">blok</span></div>
					</div>
					<div class="live"><i></i>Ketersediaan diperbarui otomatis dari tim penjualan</div>
				</div>
			{/if}
		</header>

		{#if !adaPeta}
			<div class="panel kosong">
				<div class="panel-judul">Site plan sedang tidak tersedia</div>
				<p>Kami sedang memperbarui data unit {data.project.name}. Tanyakan unit yang masih tersedia langsung ke tim kami.</p>
				<a class="wa" href={waUmum} target="_blank" rel="noopener">Tanya via WhatsApp</a>
			</div>
		{:else}
			<div class="alat">
				{#if daftarTipe.length > 1}
					<div class="chips">
						<button class="chip" class:on={!tipe} onclick={() => (tipe = null)}>Semua tipe <small>{jumlahAda(null)}</small></button>
						{#each daftarTipe as t (t)}
							<button class="chip" class:on={tipe === t} onclick={() => (tipe = tipe === t ? null : t)}>{t} <small>{jumlahAda(t)}</small></button>
						{/each}
					</div>
				{/if}
				<div class="cari">
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>
					<input type="search" bind:value={cari} oninput={ketikCari} placeholder="Cari unit, mis. I15 atau Blok M" autocomplete="off" aria-label="Cari unit" />
					{#if pesanCari}<div class="cari-pesan">{pesanCari}</div>{/if}
				</div>
			</div>

			<div class="utama">
				<div class="peta" class:siang={mode === 'siang'} class:mulai>
					<div
						class="vp"
						class:geser={menggeser}
						bind:this={vp}
						onpointerdown={pointerDown}
						onpointermove={pointerMove}
						onpointerup={pointerUp}
						onpointercancel={pointerUp}
						onpointerleave={() => {
							hover = null;
							sorot = [-999, -999];
						}}
						role="application"
						aria-label="Site plan {data.project.name}. Tarik untuk menggeser, roda mouse atau cubit untuk zoom."
					>
						<div
							class="stage"
							class:terbang
							style:width="{ukuran?.w ?? 0}px"
							style:height="{ukuran?.h ?? 0}px"
							style:transform="translate({view.tx}px, {view.ty}px) scale({view.s})"
						>
							<img
								bind:this={img}
								src="/site-plan/{data.project.slug}/gambar?v={data.sitePlan?.versi}"
								alt="Site plan {data.project.name}"
								draggable="false"
								onload={gambarSiap}
							/>
							{#if ukuran}
								<svg viewBox="0 0 {ukuran.w} {ukuran.h}" width={ukuran.w} height={ukuran.h}>
									<defs>
										<linearGradient id="emas" x1="0" y1="0" x2="1" y2="1">
											<stop offset="0" stop-color="#f6dc8c"></stop>
											<stop offset="1" stop-color="#d4af37"></stop>
										</linearGradient>
										<pattern id="arsir" patternUnits="userSpaceOnUse" width={5 * sat} height={5 * sat} patternTransform="rotate(45)">
											<rect width={5 * sat} height={5 * sat} fill="#17243f"></rect>
											<line x1="0" y1="0" x2="0" y2={5 * sat} stroke="rgba(120,135,165,0.4)" stroke-width={1.2 * sat}></line>
										</pattern>
										<pattern id="arsir-siang" patternUnits="userSpaceOnUse" width={5 * sat} height={5 * sat} patternTransform="rotate(45)">
											<rect width={5 * sat} height={5 * sat} fill="#d9dee7"></rect>
											<line x1="0" y1="0" x2="0" y2={5 * sat} stroke="rgba(10,31,68,0.16)" stroke-width={1.2 * sat}></line>
										</pattern>
									</defs>
									{#each units as u (u.id)}
										{@const j = jedaNyala.get(u.id)}
										<g
											class="u"
											class:ada={u.tersedia}
											class:habis={!u.tersedia}
											class:redup={saring && !cocok(u)}
											class:pilih={pilihId === u.id}
											data-id={u.id}
											style:--d="{j?.d ?? 0}s"
											style:--n="{j?.n ?? 0}s"
										>
											<polygon points={titik(u.peta)} />
											<text x={u.c[0]} y={u.c[1]} font-size={u.font}>{u.kode}</text>
										</g>
									{/each}
									{#if pilihan}
										{#key efekKe}
											<polygon class="garis-pilih" points={titik(pilihan.peta)} pathLength="200" />
											{#each [0, 1, 2] as i (i)}
												<circle class="cincin" cx={pilihan.c[0]} cy={pilihan.c[1]} r={46 * sat} style:animation-delay="{0.5 + i * 0.26}s" />
											{/each}
										{/key}
									{/if}
								</svg>
							{/if}
						</div>
						<div class="sorot" style:--x="{sorot[0]}px" style:--y="{sorot[1]}px"></div>
					</div>

					<div class="peta-atas">
						<span class="petunjuk" class:hilang={petunjukHilang}><i></i>Klik unit emas untuk detail</span>
						<div class="mode" role="group" aria-label="Tampilan peta">
							<button class:on={mode === 'malam'} onclick={() => (mode = 'malam')}>Malam</button>
							<button class:on={mode === 'siang'} onclick={() => (mode = 'siang')}>Siang</button>
						</div>
					</div>
					<div class="kontrol">
						<button onclick={() => zoomTengah(1.45)} aria-label="Perbesar">+</button>
						<button onclick={() => zoomTengah(1 / 1.45)} aria-label="Perkecil">−</button>
						<button
							onclick={() => {
								blok = null;
								disentuh = false;
								lihatSemua(true);
							}}
							aria-label="Lihat seluruh site plan"
						>
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path></svg>
						</button>
					</div>
					<div class="legenda">
						<span><i class="lg-ada"></i>Tersedia <b>{jumlahAda(tipe)}</b></span>
						<span><i class="lg-habis"></i>Tidak tersedia <b>{sesuaiTipe.length - jumlahAda(tipe)}</b></span>
					</div>
				</div>

				<aside class="samping">
					{#if pilihan}
						{@const u = pilihan}
						{#key u.id}
							<section class="panel detail" class:habis={!u.tersedia}>
								<div class="detail-kepala">
									<div class="panel-judul" style="margin:0">Unit terpilih</div>
									<button class="tutup" onclick={lepas} aria-label="Tutup">✕</button>
								</div>
								<div class="d-kode">Blok {u.blok} <span>No. {nomorTampil(u.nomor)}</span></div>
								{#if u.tersedia}
									<span class="d-status ada"><i></i>Tersedia</span>
								{:else}
									<span class="d-status habis"><i></i>Tidak tersedia</span>
								{/if}
								<div class="d-baris"><span>Tipe unit</span><span>{u.tipe}</span></div>
								<div class="d-baris">
									<span>Unit tersedia lain di Blok {u.blok}</span>
									<span>{units.filter((x) => x.blok === u.blok && x.tersedia && x.id !== u.id).length}</span>
								</div>
								{#if u.tersedia}
									<a class="wa" href={linkWA(pesanWA(u))} target="_blank" rel="noopener">
										<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"></path></svg>
										Tanya unit ini via WhatsApp
									</a>
									<div class="pesan-wa">Pesan otomatis: <b>“{pesanWA(u)}”</b></div>
									{#if data.wa.tampil}<div class="no-wa">WhatsApp marketing: <span>{data.wa.tampil}</span></div>{/if}

									<div class="hubungi">
										{#if terkirim?.id === u.id}
											<div class="terkirim" role="status">
												Terima kasih{terkirim.nama ? `, ${terkirim.nama}` : ''}. Tim kami akan menghubungi Anda tentang unit {u.kode}.
											</div>
										{:else if !bukaForm}
											<button class="tautan" onclick={() => (bukaForm = true)}>Lebih suka dihubungi? Tinggalkan nomor Anda</button>
										{:else}
											<form class="form-hubungi" onsubmit={(e) => mintaDihubungi(e, u)}>
												<div class="form-judul">Minta dihubungi tentang unit {u.kode}</div>
												<label for="hub-nama">Nama</label>
												<input id="hub-nama" bind:value={formNama} required maxlength="160" autocomplete="name" />
												<label for="hub-wa">Nomor WhatsApp</label>
												<input id="hub-wa" bind:value={formWa} required maxlength="40" inputmode="tel" autocomplete="tel" placeholder="08xx-xxxx-xxxx" />
												<input class="jebakan" tabindex="-1" autocomplete="off" aria-hidden="true" bind:value={formJebakan} />
												{#if galatForm}<div class="galat" role="alert">{galatForm}</div>{/if}
												<div class="form-aksi">
													<button type="submit" class="kirim" disabled={mengirim}>{mengirim ? 'Mengirim…' : 'Minta dihubungi'}</button>
													<button type="button" class="tautan" onclick={() => (bukaForm = false)}>Batal</button>
												</div>
											</form>
										{/if}
									</div>
								{:else}
									<div class="saran">
										<p>Unit ini sudah tidak tersedia. Unit terdekat yang masih bisa Anda pilih:</p>
										<div class="tiles">
											{#each terdekat(u) as x (x.id)}
												<button class="unit-chip" title={x.tipe} onclick={() => pilih(x.id)}>{x.kode}</button>
											{:else}
												<span class="kosong-teks">Tidak ada.</span>
											{/each}
										</div>
									</div>
								{/if}
							</section>
						{/key}
					{/if}

					<section class="panel">
						<h2 class="panel-judul">Unit tersedia per blok</h2>
						<div class="blok-grid">
							{#each perBlok as b (b.blok)}
								<button class="blok-btn" class:on={blok === b.blok} aria-pressed={blok === b.blok} onclick={() => pilihBlok(b.blok)}>
									<svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">
										<circle class="cincin-bg" cx="19" cy="19" r="15"></circle>
										<circle
											class="cincin-isi"
											cx="19"
											cy="19"
											r="15"
											stroke-dasharray={KELILING}
											stroke-dashoffset={mulai && b.total ? KELILING * (1 - b.ada.length / b.total) : KELILING}
										></circle>
									</svg>
									<span><span class="bh">{b.blok}</span><br /><span class="bs">{b.ada.length}/{b.total}</span></span>
								</button>
							{/each}
						</div>
					</section>

					<section class="panel">
						<h2 class="panel-judul">Unit tersedia{blok ? ` · Blok ${blok}` : ''}</h2>
						<div class="daftar-unit">
							{#each perBlok.filter((b) => !blok || b.blok === blok) as b (b.blok)}
								{#if b.ada.length}
									<div class="du-blok">
										<div class="du-nama"><span>Blok {b.blok}</span><span>{b.ada.length} unit</span></div>
										<div class="tiles">
											{#each b.ada as x (x.id)}
												<button class="unit-chip" title={x.tipe} onclick={() => pilih(x.id)}>{x.kode}</button>
											{/each}
										</div>
									</div>
								{:else if blok}
									<p class="kosong-teks">Semua unit di Blok {b.blok} sudah tidak tersedia.</p>
								{/if}
							{/each}
							{#if sesuaiTipe.every((u) => !u.tersedia)}
								<p class="kosong-teks">Belum ada unit tersedia untuk pilihan ini.</p>
							{/if}
						</div>
					</section>
				</aside>
			</div>

			<p class="catatan-kaki">
				Ketersediaan unit bisa berubah sewaktu-waktu dan akan dikonfirmasi oleh tim marketing Noblesse Property saat Anda
				menghubungi kami.
			</p>
		{/if}
	</div>
</div>

{#if pilihan && sempit}
	<button class="backdrop" onclick={lepas} aria-label="Tutup detail unit"></button>
{/if}

{#if hover}
	<div class="kartu-melayang" style:left="{hover.x}px" style:top="{hover.y}px" aria-hidden="true">
		<div class="km-kode">Blok {hover.u.blok} · {nomorTampil(hover.u.nomor)}</div>
		<div class="km-sub">{hover.u.tipe}</div>
		<div class="km-st" class:ada={hover.u.tersedia}>{hover.u.tersedia ? 'TERSEDIA' : 'TIDAK TERSEDIA'}</div>
	</div>
{/if}

<style>
	/* Satu tema gelap dengan sengaja: identitas Noblesse (navy malam + emas). */
	.sp {
		--navy-950: #050b1c;
		--navy-900: #060e22;
		--navy-800: #08152e;
		--navy-700: #0a1f44;
		--gold: #d4af37;
		--gold-l: #e7c76a;
		--gold-d: #a8862a;
		--ink: #f4f1e8;
		--muted: #9aa3b5;
		--muted-2: #7a8499;
		--line: rgba(212, 175, 55, 0.2);
		--line-soft: rgba(255, 255, 255, 0.08);
		--ease-fly: cubic-bezier(0.65, 0, 0.35, 1);
		--ease-out: cubic-bezier(0.16, 1, 0.3, 1);
		min-height: 100vh;
		background:
			radial-gradient(1200px 600px at 85% -10%, rgba(212, 175, 55, 0.08), transparent 60%),
			radial-gradient(900px 500px at -10% 30%, rgba(20, 48, 94, 0.55), transparent 60%),
			var(--navy-900);
		color: var(--ink);
		font-family: 'Inter', system-ui, sans-serif;
		font-size: 15px;
		line-height: 1.55;
		color-scheme: dark;
	}
	.sp :global(button) {
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	.sp :focus-visible {
		outline: 2px solid var(--gold-l);
		outline-offset: 3px;
	}
	.wrap {
		max-width: 1360px;
		margin: 0 auto;
		padding: 24px max(16px, env(safe-area-inset-right, 0px)) 56px max(16px, env(safe-area-inset-left, 0px));
	}
	.kembali {
		display: inline-block;
		font-size: 13px;
		color: var(--muted);
		margin-bottom: 26px;
		transition: color 0.2s;
	}
	.kembali:hover {
		color: var(--gold-l);
	}

	/* --- kepala --- */
	.kepala {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		gap: 24px 48px;
		align-items: end;
		margin-bottom: 28px;
	}
	.eyebrow {
		font-family: 'Cinzel', Georgia, serif;
		font-size: 12px;
		letter-spacing: 0.34em;
		color: var(--gold);
		font-weight: 600;
		text-transform: uppercase;
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.eyebrow::before {
		content: '';
		width: 32px;
		height: 1px;
		background: var(--gold);
	}
	h1 {
		font-family: 'Playfair Display', Georgia, serif;
		font-weight: 500;
		font-size: clamp(32px, 4.6vw, 56px);
		line-height: 1.06;
		margin: 14px 0;
		text-wrap: balance;
	}
	h1 em {
		font-style: italic;
		color: var(--gold-l);
	}
	.lead {
		color: var(--muted);
		max-width: 52ch;
		margin: 0;
	}
	.angka {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
	}
	.angka > div {
		padding: 16px 4px 14px 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.angka > div + div {
		padding-left: 18px;
		border-left: 1px solid var(--line-soft);
	}
	.angka .n {
		font-family: 'Playfair Display', Georgia, serif;
		font-size: clamp(30px, 3.4vw, 44px);
		line-height: 1;
		font-variant-numeric: tabular-nums lining-nums;
	}
	.angka .n.emas {
		color: var(--gold-l);
	}
	.angka .l {
		font-size: 12px;
		color: var(--muted);
	}
	.live {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		color: var(--muted);
		margin-top: 12px;
	}
	.live i {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: #25d366;
		position: relative;
	}
	.live i::after {
		content: '';
		position: absolute;
		inset: -4px;
		border-radius: 50%;
		border: 1.5px solid #25d366;
		animation: ping 2s var(--ease-out) infinite;
	}
	@keyframes ping {
		from { transform: scale(0.5); opacity: 1; }
		to { transform: scale(1.8); opacity: 0; }
	}

	/* --- alat --- */
	.alat {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		align-items: center;
		margin-bottom: 14px;
	}
	.chips {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.chip {
		height: 36px;
		padding: 0 14px;
		border-radius: 999px;
		border: 1px solid var(--line-soft);
		background: rgba(255, 255, 255, 0.03);
		color: var(--muted) !important;
		font-size: 13px !important;
		font-weight: 500;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		transition: border-color 0.2s, color 0.2s, background 0.2s;
	}
	.chip small {
		color: var(--muted-2);
		font-size: 11.5px;
	}
	.chip:hover {
		border-color: var(--line);
		color: var(--ink) !important;
	}
	.chip.on {
		border-color: var(--gold);
		color: var(--navy-800) !important;
		background: var(--gold-l);
	}
	.chip.on small {
		color: var(--navy-700);
	}
	.cari {
		margin-left: auto;
		position: relative;
		width: min(320px, 100%);
	}
	.cari input {
		width: 100%;
		height: 40px;
		padding: 0 14px 0 40px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: rgba(6, 14, 34, 0.7);
		color: var(--ink);
		font: inherit;
		font-size: 14px;
	}
	.cari input::placeholder {
		color: var(--muted-2);
	}
	.cari input:focus {
		outline: none;
		border-color: var(--gold);
		box-shadow: 0 0 0 4px rgba(212, 175, 55, 0.15);
	}
	.cari svg {
		position: absolute;
		left: 14px;
		top: 12px;
		color: var(--gold);
		pointer-events: none;
	}
	.cari-pesan {
		position: absolute;
		z-index: 5;
		left: 12px;
		top: 46px;
		padding: 4px 10px;
		border-radius: 8px;
		background: var(--navy-700);
		border: 1px solid var(--line);
		font-size: 12px;
		color: var(--gold-l);
		white-space: nowrap;
		animation: naik 0.35s var(--ease-out);
	}

	.utama {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 360px;
		gap: 20px;
		align-items: start;
	}

	/* --- peta --- */
	.peta {
		position: relative;
		border-radius: 18px;
		overflow: hidden;
		border: 1px solid var(--line);
		background: var(--navy-950);
		box-shadow: 0 40px 80px -40px rgba(0, 0, 0, 0.8);
	}
	.peta::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
		background-image:
			radial-gradient(ellipse at 55% 50%, transparent 55%, rgba(5, 11, 28, 0.6)),
			linear-gradient(rgba(212, 175, 55, 0.04) 1px, transparent 1px),
			linear-gradient(90deg, rgba(212, 175, 55, 0.04) 1px, transparent 1px);
		background-size: 100% 100%, 32px 32px, 32px 32px;
		pointer-events: none;
	}
	.peta.siang {
		background: #f4f5f8;
	}
	.peta.siang::before {
		display: none;
	}
	.vp {
		position: relative;
		height: min(76vh, 780px);
		min-height: 420px;
		overflow: hidden;
		touch-action: none;
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
	}
	.vp.geser {
		cursor: grabbing;
	}
	.stage {
		position: absolute;
		left: 0;
		top: 0;
		transform-origin: 0 0;
		will-change: transform;
		background: var(--navy-950);
	}
	.peta.siang .stage {
		background: #f4f5f8;
	}
	.stage.terbang {
		transition: transform 0.95s var(--ease-fly);
	}
	.stage img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		pointer-events: none;
		filter: invert(1) hue-rotate(180deg) saturate(0.45) brightness(0.8) contrast(0.9);
		mix-blend-mode: screen;
		opacity: 0.9;
	}
	.mulai .stage img {
		animation: blueprint 1.6s var(--ease-out) both;
	}
	@keyframes blueprint {
		from {
			opacity: 0.25;
			transform: scale(1.03);
			filter: invert(1) hue-rotate(180deg) saturate(0.45) brightness(0.8) contrast(0.9) blur(3px);
		}
	}
	.peta.siang .stage img {
		filter: none;
		mix-blend-mode: multiply;
		opacity: 1;
		animation: none;
	}
	.stage svg {
		position: absolute;
		inset: 0;
		overflow: visible;
	}

	.u {
		cursor: pointer;
		transition: opacity 0.35s;
	}
	.u polygon {
		vector-effect: non-scaling-stroke;
		transition: fill-opacity 0.25s, stroke-width 0.2s;
	}
	.u text {
		font-family: 'Inter', system-ui, sans-serif;
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: central;
		pointer-events: none;
	}
	.u.ada polygon {
		fill: url(#emas);
		fill-opacity: 0.94;
		stroke: #fff1c1;
		stroke-opacity: 0.75;
		stroke-width: 0.8;
	}
	.u.ada text {
		fill: var(--navy-800);
	}
	.u.habis polygon {
		fill: url(#arsir);
		stroke: rgba(154, 163, 181, 0.3);
		stroke-width: 0.6;
	}
	.u.habis text {
		fill: #6b7792;
		font-weight: 600;
	}
	.peta.siang .u.habis polygon {
		fill: url(#arsir-siang);
		stroke: rgba(10, 31, 68, 0.25);
	}
	.peta.siang .u.habis text {
		fill: #7b8597;
	}
	.mulai .u.ada polygon {
		animation: nyala 0.9s var(--ease-out) both, napas 5s ease-in-out infinite;
		animation-delay: var(--d), calc(var(--d) + 1s + var(--n));
	}
	.mulai .u.ada text {
		animation: muncul 0.6s ease both;
		animation-delay: calc(var(--d) + 0.25s);
	}
	.mulai .u.habis {
		animation: muncul 0.8s ease both;
		animation-delay: var(--d);
	}
	@keyframes nyala {
		0% { fill-opacity: 0.1; stroke-width: 0.2; }
		45% { fill-opacity: 1; stroke-width: 3; }
		100% { fill-opacity: 0.94; stroke-width: 0.8; }
	}
	@keyframes napas {
		0%, 100% { fill-opacity: 0.94; }
		50% { fill-opacity: 0.76; }
	}
	@keyframes muncul {
		from { opacity: 0.3; }
		to { opacity: 1; }
	}
	.u.ada:hover polygon {
		fill-opacity: 1 !important;
		stroke: #fff;
		stroke-opacity: 1;
		stroke-width: 2.5;
		animation-play-state: paused;
	}
	.u.habis:hover polygon {
		stroke: rgba(231, 199, 106, 0.6);
		stroke-width: 1.5;
	}
	.u.redup {
		opacity: 0.15 !important;
		animation: none !important;
	}
	.u.redup polygon,
	.u.redup text {
		animation: none !important;
	}
	.u.pilih polygon {
		stroke: #fff;
		stroke-opacity: 1;
		stroke-width: 2.5;
		fill-opacity: 1 !important;
		animation: none !important;
	}
	.u.habis.pilih {
		opacity: 1;
	}
	.u.habis.pilih polygon {
		stroke: var(--gold-l);
	}
	.garis-pilih {
		fill: none;
		stroke: #fff;
		stroke-width: 2.5;
		vector-effect: non-scaling-stroke;
		pointer-events: none;
		stroke-dasharray: 200;
		stroke-dashoffset: 200;
		animation: gambar 0.9s var(--ease-out) forwards;
	}
	@keyframes gambar {
		to { stroke-dashoffset: 0; }
	}
	.cincin {
		fill: none;
		stroke: var(--gold-l);
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
		pointer-events: none;
		transform-box: fill-box;
		transform-origin: center;
		opacity: 0;
		animation: riak 1.5s var(--ease-out) both;
	}
	@keyframes riak {
		from { transform: scale(0.08); opacity: 0.9; }
		to { transform: scale(1); opacity: 0; }
	}
	.sorot {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: radial-gradient(circle 180px at var(--x) var(--y), rgba(231, 199, 106, 0.16), transparent 70%);
		mix-blend-mode: screen;
	}
	.peta.siang .sorot {
		display: none;
	}

	.peta-atas {
		position: absolute;
		z-index: 2;
		top: 14px;
		left: 14px;
		right: 14px;
		display: flex;
		justify-content: space-between;
		gap: 10px;
		pointer-events: none;
	}
	.petunjuk {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 7px 14px;
		border-radius: 999px;
		background: rgba(6, 14, 34, 0.78);
		border: 1px solid var(--line);
		backdrop-filter: blur(8px);
		font-size: 12.5px;
		transition: opacity 0.5s, transform 0.5s;
	}
	.petunjuk i {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--gold);
		box-shadow: 0 0 12px var(--gold);
	}
	.petunjuk.hilang {
		opacity: 0;
		transform: translateY(-8px);
	}
	.mode {
		pointer-events: auto;
		display: inline-flex;
		padding: 3px;
		border-radius: 999px;
		background: rgba(6, 14, 34, 0.78);
		border: 1px solid var(--line);
		backdrop-filter: blur(8px);
	}
	.mode button {
		border: 0;
		background: none;
		padding: 5px 12px;
		border-radius: 999px;
		font-size: 12px !important;
		color: var(--muted) !important;
	}
	.mode button.on {
		background: var(--gold-l);
		color: var(--navy-800) !important;
		font-weight: 600;
	}
	.kontrol {
		position: absolute;
		z-index: 2;
		left: 14px;
		bottom: 14px;
		display: flex;
		flex-direction: column;
		border-radius: 12px;
		overflow: hidden;
		background: rgba(6, 14, 34, 0.82);
		border: 1px solid var(--line);
		backdrop-filter: blur(8px);
	}
	.kontrol button {
		width: 40px;
		height: 40px;
		border: 0;
		background: none;
		color: var(--gold-l) !important;
		font-size: 18px !important;
		display: grid;
		place-items: center;
		border-bottom: 1px solid var(--line-soft);
	}
	.kontrol button:last-child {
		border-bottom: 0;
	}
	.kontrol button:hover {
		background: rgba(212, 175, 55, 0.12);
	}
	.legenda {
		position: absolute;
		z-index: 2;
		right: 14px;
		bottom: 14px;
		display: flex;
		gap: 14px;
		padding: 8px 14px;
		border-radius: 12px;
		background: rgba(6, 14, 34, 0.82);
		border: 1px solid var(--line);
		backdrop-filter: blur(8px);
		font-size: 12px;
		pointer-events: none;
	}
	.legenda span {
		display: inline-flex;
		align-items: center;
		gap: 7px;
	}
	.legenda b {
		font-weight: 600;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.lg-ada {
		width: 16px;
		height: 16px;
		border-radius: 4px;
		background: linear-gradient(135deg, #f6dc8c, #d4af37);
		border: 1px solid #fff1c1;
		box-shadow: 0 0 10px rgba(212, 175, 55, 0.5);
	}
	.lg-habis {
		width: 16px;
		height: 16px;
		border-radius: 4px;
		border: 1px solid rgba(154, 163, 181, 0.4);
		background: repeating-linear-gradient(45deg, rgba(120, 135, 165, 0.55) 0 1.5px, #17243f 1.5px 5px);
	}

	.kartu-melayang {
		position: fixed;
		z-index: 50;
		pointer-events: none;
		min-width: 170px;
		padding: 10px 14px;
		border-radius: 12px;
		background: rgba(6, 14, 34, 0.92);
		border: 1px solid rgba(212, 175, 55, 0.2);
		box-shadow: 0 20px 40px -12px rgba(0, 0, 0, 0.7);
		backdrop-filter: blur(10px);
		color: #f4f1e8;
		transform: translate(16px, 16px);
		animation: naik 0.2s cubic-bezier(0.16, 1, 0.3, 1);
	}
	.km-kode {
		font-family: 'Playfair Display', Georgia, serif;
		font-size: 18px;
		line-height: 1.1;
	}
	.km-sub {
		font-size: 12px;
		color: #9aa3b5;
		margin-top: 2px;
	}
	.km-st {
		display: inline-block;
		margin-top: 8px;
		padding: 2px 9px;
		border-radius: 999px;
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.08em;
		background: #1b2740;
		color: #a3adc2;
		border: 1px solid rgba(154, 163, 181, 0.25);
	}
	.km-st.ada {
		background: linear-gradient(135deg, #f6dc8c, #d4af37);
		color: #08152e;
		border-color: transparent;
	}

	/* --- kolom kanan --- */
	.samping {
		display: flex;
		flex-direction: column;
		gap: 16px;
		min-width: 0;
	}
	.panel {
		border-radius: 18px;
		border: 1px solid var(--line);
		background: linear-gradient(180deg, rgba(20, 48, 94, 0.35), rgba(8, 21, 46, 0.6));
		padding: 20px;
	}
	.panel-judul {
		font-family: 'Cinzel', Georgia, serif;
		font-size: 11px;
		letter-spacing: 0.3em;
		color: var(--gold);
		font-weight: 600;
		text-transform: uppercase;
		margin: 0 0 14px;
	}
	.panel.kosong {
		max-width: 560px;
	}
	.panel.kosong p {
		color: var(--muted);
		margin: 0 0 4px;
	}
	.blok-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}
	.blok-btn {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px;
		border-radius: 12px;
		border: 1px solid var(--line-soft);
		background: rgba(255, 255, 255, 0.02);
		text-align: left;
		transition: border-color 0.2s, background 0.2s, transform 0.2s var(--ease-out);
	}
	.blok-btn:hover {
		border-color: var(--line);
		transform: translateY(-2px);
	}
	.blok-btn.on {
		border-color: var(--gold);
		background: rgba(212, 175, 55, 0.1);
	}
	.blok-btn svg {
		flex: none;
	}
	.cincin-bg {
		fill: none;
		stroke: rgba(255, 255, 255, 0.08);
		stroke-width: 3;
	}
	.cincin-isi {
		fill: none;
		stroke: var(--gold);
		stroke-width: 3;
		stroke-linecap: round;
		transform: rotate(-90deg);
		transform-origin: 50% 50%;
		transition: stroke-dashoffset 1.4s var(--ease-out);
	}
	.bh {
		font-family: 'Playfair Display', Georgia, serif;
		font-size: 17px;
		line-height: 1;
	}
	.bs {
		font-size: 11px;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.daftar-unit {
		display: flex;
		flex-direction: column;
		gap: 12px;
		max-height: 330px;
		overflow-y: auto;
		padding-right: 4px;
	}
	.du-blok {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}
	.du-nama {
		font-size: 12px;
		color: var(--muted);
		display: flex;
		justify-content: space-between;
	}
	.tiles {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.unit-chip {
		min-width: 46px;
		height: 32px;
		padding: 0 10px;
		border-radius: 8px;
		border: 1px solid rgba(212, 175, 55, 0.35);
		background: rgba(212, 175, 55, 0.08);
		color: var(--gold-l) !important;
		font-weight: 600;
		font-size: 12.5px !important;
		font-variant-numeric: tabular-nums;
		transition: background 0.2s, color 0.2s, transform 0.2s var(--ease-out);
	}
	.unit-chip:hover {
		background: var(--gold);
		color: var(--navy-800) !important;
		transform: translateY(-2px);
	}
	.kosong-teks {
		font-size: 13px;
		color: var(--muted);
		margin: 0;
	}

	/* --- detail unit --- */
	.detail {
		position: relative;
		overflow: hidden;
		animation: naik 0.5s var(--ease-out);
	}
	.detail::after {
		content: '';
		position: absolute;
		top: -60px;
		right: -60px;
		width: 180px;
		height: 180px;
		border-radius: 50%;
		background: radial-gradient(circle, rgba(212, 175, 55, 0.22), transparent 70%);
		pointer-events: none;
	}
	.detail.habis::after {
		background: radial-gradient(circle, rgba(154, 163, 181, 0.15), transparent 70%);
	}
	.detail-kepala {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 10px;
	}
	.tutup {
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		border: 1px solid var(--line-soft);
		background: rgba(255, 255, 255, 0.04);
		color: var(--muted) !important;
		font-size: 14px !important;
	}
	.d-kode {
		font-family: 'Playfair Display', Georgia, serif;
		font-size: 34px;
		line-height: 1.05;
		margin: 2px 0 12px;
	}
	.d-kode span {
		color: var(--gold-l);
		font-style: italic;
	}
	.d-status {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 5px 12px;
		border-radius: 999px;
		font-size: 12.5px;
		font-weight: 600;
	}
	.d-status.ada {
		background: linear-gradient(135deg, #f6dc8c, #d4af37);
		color: var(--navy-800);
		box-shadow: 0 8px 20px -8px rgba(212, 175, 55, 0.7);
	}
	.d-status.ada i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--navy-800);
	}
	.d-status.habis {
		background: #1b2740;
		color: #a3adc2;
		border: 1px solid rgba(154, 163, 181, 0.25);
	}
	.d-status.habis i {
		width: 9px;
		height: 1.5px;
		background: #a3adc2;
	}
	.d-baris {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line-soft);
		font-size: 14px;
	}
	.d-status + .d-baris {
		margin-top: 16px;
		border-top: 1px solid var(--line-soft);
	}
	.d-baris span:first-child {
		color: var(--muted);
	}
	.wa {
		position: relative;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		width: 100%;
		min-height: 52px;
		margin-top: 18px;
		padding: 0 16px;
		border-radius: 14px;
		background: linear-gradient(135deg, var(--gold-l), var(--gold) 55%, var(--gold-d));
		color: var(--navy-800);
		font-weight: 600;
		font-size: 15px;
		box-shadow: 0 14px 30px -12px rgba(212, 175, 55, 0.7);
		transition: transform 0.25s var(--ease-out), box-shadow 0.25s;
	}
	.wa::before {
		content: '';
		position: absolute;
		top: 0;
		left: -60%;
		width: 40%;
		height: 100%;
		background: linear-gradient(100deg, transparent, rgba(255, 255, 255, 0.55), transparent);
		transform: skewX(-20deg);
		animation: kilau 3.2s ease-in-out infinite 1s;
	}
	@keyframes kilau {
		0%, 60% { left: -60%; }
		100% { left: 130%; }
	}
	.wa:hover {
		transform: translateY(-2px);
		box-shadow: 0 20px 36px -12px rgba(212, 175, 55, 0.85);
	}
	.panel.kosong .wa {
		max-width: 320px;
	}
	.pesan-wa {
		margin-top: 12px;
		padding: 10px 12px;
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.03);
		border: 1px solid var(--line-soft);
		font-size: 12.5px;
		color: var(--muted);
	}
	.pesan-wa b {
		color: var(--ink);
		font-weight: 500;
	}
	.no-wa {
		margin-top: 8px;
		font-size: 11.5px;
		color: var(--muted-2);
	}
	.no-wa span {
		user-select: all;
		color: var(--muted);
	}
	.saran {
		margin-top: 16px;
	}
	.hubungi {
		margin-top: 16px;
		padding-top: 14px;
		border-top: 1px solid var(--line-soft);
	}
	.tautan {
		border: 0;
		background: none;
		padding: 0;
		font-size: 13px !important;
		color: var(--gold-l) !important;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.form-hubungi {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.form-judul {
		font-size: 13.5px;
		font-weight: 600;
		margin-bottom: 4px;
	}
	.form-hubungi label {
		font-size: 12px;
		color: var(--muted);
		margin-top: 4px;
	}
	.form-hubungi input {
		height: 40px;
		padding: 0 12px;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: rgba(6, 14, 34, 0.7);
		color: var(--ink);
		font: inherit;
		font-size: 14px;
	}
	.form-hubungi input:focus {
		outline: none;
		border-color: var(--gold);
		box-shadow: 0 0 0 3px rgba(212, 175, 55, 0.15);
	}
	.form-hubungi .jebakan {
		position: absolute;
		left: -9999px;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
	.form-aksi {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 8px;
	}
	.kirim {
		height: 40px;
		padding: 0 18px;
		border-radius: 10px;
		border: 1px solid var(--gold);
		background: rgba(212, 175, 55, 0.12);
		color: var(--gold-l) !important;
		font-weight: 600;
		font-size: 13.5px !important;
	}
	.kirim:hover:not(:disabled) {
		background: var(--gold);
		color: var(--navy-800) !important;
	}
	.kirim:disabled {
		opacity: 0.6;
	}
	.galat {
		font-size: 12.5px;
		color: #f97066;
	}
	.terkirim {
		padding: 10px 12px;
		border-radius: 10px;
		background: rgba(37, 211, 102, 0.1);
		border: 1px solid rgba(37, 211, 102, 0.35);
		font-size: 13px;
		color: #bff0d3;
	}
	.saran p {
		font-size: 13px;
		color: var(--muted);
		margin: 0 0 10px;
	}
	@keyframes naik {
		from { opacity: 0.001; transform: translateY(10px); }
		to { opacity: 1; transform: none; }
	}
	.catatan-kaki {
		margin-top: 18px;
		font-size: 12px;
		color: var(--muted-2);
		max-width: 70ch;
	}
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 44;
		border: 0;
		background: rgba(5, 11, 28, 0.55);
	}

	@media (max-width: 980px) {
		.kepala,
		.utama {
			grid-template-columns: minmax(0, 1fr);
		}
		.cari {
			margin-left: 0;
			width: 100%;
		}
		.vp {
			height: 64vh;
			min-height: 360px;
		}
		.blok-grid {
			grid-template-columns: repeat(6, minmax(0, 1fr));
		}
		.blok-btn {
			flex-direction: column;
			gap: 6px;
			padding: 10px 4px;
			text-align: center;
		}
		.detail {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 45;
			max-height: 74vh;
			overflow-y: auto;
			border-radius: 22px 22px 0 0;
			border-bottom: 0;
			background: linear-gradient(180deg, #11284f, var(--navy-800));
			box-shadow: 0 -30px 60px -20px rgba(0, 0, 0, 0.8);
			padding-bottom: calc(22px + env(safe-area-inset-bottom, 0px));
			animation: lembar 0.5s var(--ease-out);
		}
		@keyframes lembar {
			from { transform: translateY(100%); }
			to { transform: none; }
		}
	}
	@media (max-width: 560px) {
		.blok-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.angka .n {
			font-size: 28px;
		}
		.legenda {
			right: 10px;
			bottom: 10px;
			gap: 10px;
			padding: 7px 10px;
			font-size: 11px;
		}
		.kontrol {
			left: 10px;
			bottom: 58px;
		}
		.peta-atas {
			top: 10px;
			left: 10px;
			right: 10px;
		}
		.petunjuk {
			font-size: 11.5px;
			padding: 6px 10px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sp *,
		.sp *::before,
		.sp *::after {
			animation-duration: 0.01ms !important;
			animation-iteration-count: 1 !important;
			transition-duration: 0.01ms !important;
		}
	}
</style>
