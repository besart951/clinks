<script lang="ts">
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import { page } from '$app/state';
	import { bookingWidgetUrl, widgetSnippet } from '#lib/features/booking/embed';
	import QRCode from 'qrcode';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import Share from '@lucide/svelte/icons/share';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	import Code from '@lucide/svelte/icons/code';
	import Printer from '@lucide/svelte/icons/printer';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import { publicRoutes, webLink } from '@clinks/contracts/public-links';
	import type { BookingSettingsView } from '@clinks/contracts/booking-admin';
	import QrCode from '#lib/components/common/QrCode.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	/** The booking link to hand out: as a QR code for print and as a widget for the practice's website. */
	let { settings }: { settings: BookingSettingsView } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const link = (key: string) => webLink(page.url.href, publicRoutes.booking(key));
	const live = $derived(link(settings.slug || settings.publicToken));
	const widget = $derived(bookingWidgetUrl(page.url.href, settings.slug || settings.publicToken));
	const snippet = $derived(widgetSnippet(widget, workspace.t('ui.ws.booking.title')));
	let showPreview = $state(false);
	let embedding = $state(false);
	let sharing = $state(false);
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

<details bind:open={sharing} class="group bg-card rounded-[var(--detail-radius)] border">
	<summary
		class="focus-visible:ring-ring hover:bg-accent flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-[var(--detail-radius)] px-3 py-2 text-sm font-semibold focus-visible:ring-2 [&::-webkit-details-marker]:hidden"
	>
		<Share class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.booking.share')}
		<span class="text-muted-foreground min-w-0 text-xs font-normal">{workspace.t('ui.ws.booking.links')}</span>
		<ChevronDown aria-hidden="true" class="ms-auto size-4 shrink-0 group-open:rotate-180" />
	</summary>
	{#if sharing}
		<div class="grid min-w-0 gap-3 border-t p-3">
			<div class="flex flex-wrap items-start gap-3">
				<div class="booking-print bg-card shrink-0 rounded-lg border p-1">
					<QrCode value={live} label={workspace.t('ui.ws.booking.qr')} /><span class="hidden print:block">{live}</span>
				</div>
				<div class="grid min-w-0 flex-1 basis-32 gap-2">
					<p class="text-sm font-medium">{workspace.t('ui.ws.booking.qr_title')}</p>
					<p class="text-muted-foreground text-xs leading-relaxed">{workspace.t('ui.ws.booking.qr_hint')}</p>
					<div class="flex flex-wrap gap-1.5">
						{#each formats as format (format)}<Button
								variant="outline"
								size="sm"
								class="pointer-coarse:min-h-11"
								onclick={() => save(format)}
							>
								{format.toUpperCase()}
							</Button>{/each}<Button
							variant="outline"
							size="sm"
							class="pointer-coarse:min-h-11"
							onclick={() => files.print()}
						>
							<Printer aria-hidden="true" />{workspace.t('ui.ws.booking.print_qr')}
						</Button>
					</div>
				</div>
			</div>
			<Button variant="outline" class="min-h-11 whitespace-normal" onclick={() => (embedding = true)}>
				<Code aria-hidden="true" />{workspace.t('ui.ws.booking.embed')}
			</Button>
		</div>
	{/if}
</details>

<Dialog.Root bind:open={embedding}>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-2xl" closeLabel={workspace.t('ui.ws.close')}>
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.booking.embed')}</Dialog.Title>
		</Dialog.Header>
		<div class="grid min-w-0 gap-3">
			<FormField id="{uid}-embed" label={workspace.t('ui.ws.booking.embed_code')}>
				<Textarea id="{uid}-embed" readonly rows={4} value={snippet} class="font-mono text-xs" />
			</FormField>
			<Button variant="outline" class="min-h-11 justify-self-start" onclick={() => copy(snippet)}>
				{workspace.t('ui.ws.booking.copy')}
			</Button>
			<SwitchRow label={workspace.t('ui.ws.booking.preview_widget')} bind:checked={showPreview} />
			{#if showPreview}<iframe
					title={workspace.t('ui.ws.booking.title')}
					src={widget.href}
					class="h-[42rem] w-full rounded-md border"
				></iframe>{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>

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
