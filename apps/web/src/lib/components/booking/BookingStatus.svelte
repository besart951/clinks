<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { PublicBookingLinks } from '#lib/features/booking/embed';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
	import Copy from '@lucide/svelte/icons/copy';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';

	/** Whether patients can book, and the public link they book under. */
	let {
		model,
		links,
	}: {
		model: Pick<BookingPractice, 'settings' | 'draft' | 'busy' | 'setEnabled'>;
		links: Pick<PublicBookingLinks, 'prefix' | 'live' | 'fallback' | 'preview'>;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const settings = $derived(model.settings!);
	const draft = $derived(model.draft!);
	const { slug, slugError } = $derived(draft);
	const { prefix, live, fallback, preview } = $derived(links);
	const unsaved = $derived(!slugError && slug !== '' && slug !== settings.slug);

	function copy(value: string) {
		return workspace.run(() => workspace.platform.files.copyText(value), { success: 'ui.ws.booking.copied' });
	}
</script>

<SettingsCard card={{ title: workspace.t('ui.ws.booking.group.status') }}>
	{#snippet actions()}
		{#if !settings.enabled}<StatusBadge tone="warning" label={workspace.t('ui.ws.booking.paused')} />{/if}
	{/snippet}
	<div class="grid gap-4">
		<label for="{uid}-enabled" class="bg-muted/40 flex min-h-11 items-center gap-3 rounded-lg border p-3 text-sm">
			<span class="min-w-0 flex-1">
				<span class="block font-medium">{workspace.t('ui.ws.booking.enabled')}</span>
				<span id="{uid}-enabled-hint" class="text-muted-foreground block text-xs">
					{workspace.t('ui.ws.booking.enabled_hint')}
				</span>
			</span>
			<Switch
				id="{uid}-enabled"
				checked={draft.form.enabled}
				disabled={model.busy}
				aria-describedby="{uid}-enabled-hint"
				onCheckedChange={(enabled) => void model.setEnabled(enabled)}
			/>
		</label>

		<div class="grid gap-1.5">
			<label for="{uid}-slug" class="text-sm leading-none font-medium">{workspace.t('ui.ws.booking.slug')}</label>
			<InputGroup.Root>
				<InputGroup.Addon class="max-w-[60%] min-w-0">
					<InputGroup.Text class="block truncate" title={prefix}>{prefix}</InputGroup.Text>
				</InputGroup.Addon>
				<InputGroup.Input
					id="{uid}-slug"
					bind:value={draft.slug}
					maxlength={48}
					autocomplete="off"
					spellcheck={false}
					aria-invalid={slugError}
					aria-describedby="{uid}-slug-hint"
				/>
			</InputGroup.Root>
			<p
				id="{uid}-slug-hint"
				class="text-xs [overflow-wrap:anywhere] {slugError
					? 'text-destructive'
					: slug
						? 'text-emerald-700 dark:text-emerald-400'
						: 'text-muted-foreground'}"
				aria-live="polite"
			>
				{#if slugError || !slug}{workspace.t('ui.ws.booking.slug_hint')}{:else if unsaved}{workspace.t(
						'ui.ws.booking.link_preview',
					)} · {preview(slug)}{:else}{workspace.t('ui.ws.booking.slug_valid')}{/if}
			</p>
		</div>

		<div class="flex flex-wrap gap-2">
			<Button class="h-auto min-h-11 flex-auto gap-1.5 px-2 whitespace-normal" onclick={() => copy(live)}>
				<Copy aria-hidden="true" />{workspace.t('ui.ws.booking.copy_link')}
			</Button>
			<Button
				variant="outline"
				class="h-auto min-h-11 flex-auto gap-1.5 px-2 whitespace-normal"
				href={live}
				target="_blank"
				rel="noopener"
			>
				<ExternalLink aria-hidden="true" />{workspace.t('ui.ws.booking.open_preview')}
			</Button>
		</div>

		<details class="group border-t pt-1">
			<summary class="flex min-h-11 cursor-pointer items-center text-sm font-medium">
				{workspace.t('ui.ws.booking.fallback')}
			</summary>
			<div class="grid gap-2 pb-1">
				<p class="text-muted-foreground text-xs break-all">{fallback}</p>
				<Button variant="outline" class="min-h-11" onclick={() => copy(fallback)}>
					<Copy aria-hidden="true" />{workspace.t('ui.ws.booking.copy')}
				</Button>
			</div>
		</details>
	</div>
</SettingsCard>
