<script lang="ts">
	import { page } from '$app/state';
	import { bookingWidgetUrl, widgetSnippet } from '#lib/features/booking/embed';
	import QRCode from 'qrcode';
	import { Button } from '@clinks/ui/components/ui/button';
	import { publicRoutes, webLink } from '@clinks/contracts/public-links';
	import type { BookingSettingsView } from '@clinks/contracts/booking-admin';
	import QrCode from '#lib/components/common/QrCode.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { settings, slugPreview }: { settings: BookingSettingsView; slugPreview: string | null } = $props();
	const w = useWorkspace();
	const link = (key: string) => webLink(page.url.href, publicRoutes.booking(key));
	const live = $derived(link(settings.slug || settings.publicToken));
	const fallback = $derived(link(settings.publicToken));
	const widget = $derived(bookingWidgetUrl(page.url.href, settings.slug || settings.publicToken));
	const snippet = $derived(widgetSnippet(widget, w.t('ui.ws.booking.title')));
	let showPreview = $state(false);
	const files = w.platform.files;
	const formats = ['svg', 'png'] as const;
	async function save(format: 'svg' | 'png') {
		await w.run(async () => {
			let blob: Blob;
			if (format === 'svg')
				blob = new Blob([await QRCode.toString(live, { type: 'svg', margin: 4 })], { type: 'image/svg+xml' });
			else {
				const canvas = await QRCode.toCanvas(live, { margin: 4, width: 600 });
				blob = await new Promise<Blob>((resolve, reject) =>
					canvas.toBlob((b) => (b ? resolve(b) : reject(new Error())), 'image/png'),
				);
			}
			files.save(blob, 'booking-qr.' + format);
		});
	}
	function copy(value: string) {
		return w.run(() => files.copyText(value), { success: 'ui.ws.booking.copied' });
	}
</script>

<section class="booking-form mt-6 border-t pt-4">
	<h3>{w.t('ui.ws.booking.links')}</h3>
	{#if slugPreview && slugPreview !== settings.slug}<p class="break-all">
			{w.t('ui.ws.booking.link_preview')} · {link(slugPreview)}
		</p>{/if}
	<div class="flex flex-wrap items-center gap-2">
		<a class="min-h-11 content-center break-all underline" href={live}>{live}</a><Button
			variant="outline"
			class="min-h-11"
			onclick={() => copy(live)}
		>
			{w.t('ui.ws.booking.copy')}
		</Button>
	</div>
	<details>
		<summary>{w.t('ui.ws.booking.fallback')}</summary>
		<p class="break-all">{fallback}</p>
		<Button variant="outline" class="min-h-11" onclick={() => copy(fallback)}>{w.t('ui.ws.booking.copy')}</Button>
	</details>
	<div class="booking-print">
		<QrCode value={live} label={w.t('ui.ws.booking.qr')} /><span class="hidden print:block">{live}</span>
	</div>
	<div class="flex flex-wrap gap-2">
		{#each formats as format (format)}<Button variant="outline" class="min-h-11" onclick={() => save(format)}>
				{format.toUpperCase()}
			</Button>{/each}<Button variant="outline" class="min-h-11" onclick={() => files.print()}>
			{w.t('ui.ws.booking.print_qr')}
		</Button>
	</div>
	<details>
		<summary>{w.t('ui.ws.booking.embed')}</summary><label>
			{w.t('ui.ws.booking.embed_code')}<textarea readonly value={snippet}></textarea>
		</label><Button variant="outline" class="min-h-11" onclick={() => copy(snippet)}>
			{w.t('ui.ws.booking.copy')}
		</Button>
		<label class="check">
			<input type="checkbox" bind:checked={showPreview} />{w.t('ui.ws.booking.preview_widget')}
		</label>
		{#if showPreview}<iframe
				title={w.t('ui.ws.booking.title')}
				src={widget.href}
				class="h-[42rem] w-full rounded-md border"
			></iframe>{/if}
	</details>
</section>

<style>
	@media print {
		:global(body:has(.booking-print) *) {
			visibility: hidden;
		}
		.booking-print,
		.booking-print :global(*) {
			visibility: visible;
		}
		.booking-print {
			position: absolute;
			inset: 1cm auto auto 1cm;
			color: black;
			background: white;
		}
		.booking-print :global(div) {
			width: 6cm;
			height: 6cm;
		}
	}
</style>
