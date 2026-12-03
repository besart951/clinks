<script lang="ts">
	import { page } from '$app/state';
	import { bookingWidgetUrl, widgetSnippet } from '#lib/features/booking/embed';
	import QRCode from 'qrcode';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import { publicRoutes, webLink } from '@clinks/contracts/public-links';
	import type { BookingSettingsView } from '@clinks/contracts/booking-admin';
	import QrCode from '#lib/components/common/QrCode.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { settings, slugPreview }: { settings: BookingSettingsView; slugPreview: string | null } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const link = (key: string) => webLink(page.url.href, publicRoutes.booking(key));
	const live = $derived(link(settings.slug || settings.publicToken));
	const fallback = $derived(link(settings.publicToken));
	const widget = $derived(bookingWidgetUrl(page.url.href, settings.slug || settings.publicToken));
	const snippet = $derived(widgetSnippet(widget, workspace.t('ui.ws.booking.title')));
	let showPreview = $state(false);
	const files = workspace.platform.files;
	const formats = ['svg', 'png'] as const;
	async function save(format: 'svg' | 'png') {
		await workspace.run(async () => {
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
		return workspace.run(() => files.copyText(value), { success: 'ui.ws.booking.copied' });
	}
</script>

<section class="mt-6 grid min-w-0 gap-3 border-t pt-6">
	<h3 class="text-[15px] font-semibold">{workspace.t('ui.ws.booking.links')}</h3>
	{#if slugPreview && slugPreview !== settings.slug}<p class="text-muted-foreground text-sm break-all">
			{workspace.t('ui.ws.booking.link_preview')} · {link(slugPreview)}
		</p>{/if}
	<div class="flex flex-wrap items-center gap-2">
		<a class="min-h-11 content-center text-sm break-all underline" href={live}>{live}</a><Button
			variant="outline"
			class="min-h-11"
			onclick={() => copy(live)}
		>
			{workspace.t('ui.ws.booking.copy')}
		</Button>
	</div>
	<details class="grid gap-2">
		<summary class="cursor-pointer py-3 text-sm font-medium">
			{workspace.t('ui.ws.booking.fallback')}
		</summary>
		<p class="text-sm break-all">{fallback}</p>
		<Button variant="outline" class="min-h-11" onclick={() => copy(fallback)}>
			{workspace.t('ui.ws.booking.copy')}
		</Button>
	</details>
	<div class="booking-print">
		<QrCode value={live} label={workspace.t('ui.ws.booking.qr')} /><span class="hidden print:block">{live}</span>
	</div>
	<div class="flex flex-wrap gap-2">
		{#each formats as format (format)}<Button variant="outline" class="min-h-11" onclick={() => save(format)}>
				{format.toUpperCase()}
			</Button>{/each}<Button variant="outline" class="min-h-11" onclick={() => files.print()}>
			{workspace.t('ui.ws.booking.print_qr')}
		</Button>
	</div>
	<details class="grid gap-2">
		<summary class="cursor-pointer py-3 text-sm font-medium">
			{workspace.t('ui.ws.booking.embed')}
		</summary>
		<FormField id="{uid}-embed" label={workspace.t('ui.ws.booking.embed_code')}>
			<Textarea id="{uid}-embed" readonly rows={4} value={snippet} class="font-mono text-xs" />
		</FormField><Button variant="outline" class="min-h-11" onclick={() => copy(snippet)}>
			{workspace.t('ui.ws.booking.copy')}
		</Button>
		<label for="{uid}-preview" class="flex min-h-11 items-center gap-3 text-sm">
			<Switch id="{uid}-preview" bind:checked={showPreview} />{workspace.t('ui.ws.booking.preview_widget')}
		</label>
		{#if showPreview}<iframe
				title={workspace.t('ui.ws.booking.title')}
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
