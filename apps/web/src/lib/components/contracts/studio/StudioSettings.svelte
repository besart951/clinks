<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import { untrack } from 'svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { contractAreas, scopeLabel } from '#lib/features/contracts/access';
	import type { Studio } from '#lib/features/contracts/studio.svelte';
	import FileDrop from '../FileDrop.svelte';

	/** Where the template belongs, how it is sent and how the page looks; replacing its source document. */
	let {
		studio,
		setKind,
		layout,
	}: {
		studio: Studio;
		setKind: (kind: 'editor' | 'pdf_overlay') => void;
		layout: (key: string, value: unknown) => void;
	} = $props();
	const workspace = useWorkspace(),
		uid = $props.id();
	const areas = $derived(contractAreas(workspace.session, 'write'));
	const attrs = $derived(studio.version.documentJson?.attrs ?? {});
	/** How long a signing link stays open: the usual spans as one choice, anything else in hours. */
	const spans = [7, 14, 30];
	let otherSpan = $state(untrack(() => !spans.includes(studio.meta.defaultExpiryHours / 24)));
	const span = $derived(otherSpan ? 'other' : String(studio.meta.defaultExpiryHours / 24));
	const row = 'flex min-h-11 items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2';
	function chooseSpan(value: string) {
		otherSpan = value === 'other';
		if (!otherSpan) studio.meta.defaultExpiryHours = Number(value) * 24;
	}
</script>

<div class="grid gap-6 text-sm">
	<section class="grid gap-3" aria-labelledby="{uid}-template">
		<h3 id="{uid}-template" class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
			{workspace.t('ui.ws.contract.section_template')}
		</h3>
		<div class="grid gap-1.5">
			<span id="{uid}-scope" class="font-medium">{workspace.t('ui.ws.contract.scope')}</span>
			<Choice
				field={{ label: workspace.t('ui.ws.contract.scope'), disabled: !studio.isNew }}
				value={studio.meta.scope}
				options={areas.map((a) => ({ value: a, label: workspace.t(scopeLabel(a)) }))}
				onchange={(value) => {
					const area = areas.find((a) => a === value);
					if (area) studio.meta.scope = area;
				}}
			/>
		</div>
		<label class="grid gap-1.5 font-medium">
			{workspace.t('ui.ws.contract.format_kind')}<Choice
				field={{ label: workspace.t('ui.ws.contract.format_kind'), disabled: !studio.isNew }}
				value={studio.meta.kind}
				options={[
					{ value: 'editor', label: workspace.t('ui.ws.contract.kind_editor') },
					{ value: 'pdf_overlay', label: workspace.t('ui.ws.contract.kind_pdf_overlay') },
				]}
				onchange={(value) => setKind(value === 'pdf_overlay' ? 'pdf_overlay' : 'editor')}
			/>
		</label>
		{#if !studio.isNew}<p class="text-xs text-muted-foreground">
				{workspace.t('ui.ws.contract.fixed_after_save')}
			</p>{/if}
		<label class="grid gap-1.5 font-medium">
			{workspace.t('ui.ws.contract.locale')}<Choice
				field={{ label: workspace.t('ui.ws.contract.locale') }}
				value={studio.meta.locale}
				options={[
					{ value: 'de-CH', label: 'Deutsch (Schweiz)' },
					{ value: 'en-US', label: 'English' },
				]}
				onchange={(value) => (studio.meta.locale = value === 'en-US' ? 'en-US' : 'de-CH')}
			/>
		</label>
	</section>

	<section class="grid gap-3" aria-labelledby="{uid}-delivery">
		<h3 id="{uid}-delivery" class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
			{workspace.t('ui.ws.contract.section_delivery')}
		</h3>
		<fieldset class="grid gap-1.5">
			<legend class="mb-1.5 font-medium">{workspace.t('ui.ws.contract.expiry_link')}</legend>
			<div class="grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-2">
				{#each [...spans.map(String), 'other'] as value (value)}
					<label
						class="grid min-h-9 cursor-pointer place-items-center rounded-lg border bg-card px-2 text-center has-checked:border-primary has-checked:bg-primary/10 has-checked:font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:min-h-11"
					>
						<input
							type="radio"
							class="sr-only"
							name="{uid}-span"
							{value}
							checked={span === value}
							onchange={() => chooseSpan(value)}
						/>
						{value === 'other'
							? workspace.t('ui.ws.contract.expiry_other')
							: workspace.t('ui.ws.contract.expiry_days', { days: value })}
					</label>
				{/each}
			</div>
			{#if otherSpan}
				<label class="mt-1.5 grid gap-1.5 font-medium">
					{workspace.t('ui.ws.contract.expiry')}<Input
						type="number"
						min={1}
						max={720}
						bind:value={studio.meta.defaultExpiryHours}
					/>
				</label>
			{/if}
		</fieldset>
		<label class={row}>
			{workspace.t('ui.ws.contract.otp')}<Switch bind:checked={studio.meta.requireOtp} />
		</label>
		<label class={row}>
			{workspace.t('ui.ws.contract.decline_allowed')}<Switch bind:checked={studio.meta.allowRecipientDecline} />
		</label>
	</section>

	{#if studio.meta.kind === 'editor'}
		<section class="grid gap-3" aria-labelledby="{uid}-page">
			<h3 id="{uid}-page" class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
				{workspace.t('ui.ws.contract.section_page')}
			</h3>
			<label class={row}>
				{workspace.t('ui.ws.contract.logo')}<Switch
					checked={attrs.showLogo === true}
					onCheckedChange={(on) => layout('showLogo', on)}
				/>
			</label>
			<label class="grid gap-1.5 font-medium">
				{workspace.t('ui.ws.contract.header')}<Input
					value={String(attrs.header ?? '')}
					onchange={(e) => layout('header', e.currentTarget.value)}
				/>
			</label>
			<label class={row}>
				{workspace.t('ui.ws.contract.footer')}<Switch
					checked={attrs.footer !== false}
					onCheckedChange={(on) => layout('footer', on)}
				/>
			</label>
			<label class="grid gap-1.5 font-medium">
				{workspace.t('ui.ws.contract.margin')}<Input
					type="number"
					min={18}
					max={140}
					value={Number(attrs.margin ?? 48)}
					onchange={(e) => {
						const input = e.currentTarget;
						if (input.value && input.validity.valid) layout('margin', input.valueAsNumber);
						else input.value = String(attrs.margin ?? 48);
					}}
				/>
			</label>
		</section>
	{/if}

	<section class="grid gap-2" aria-labelledby="{uid}-source">
		<h3 id="{uid}-source" class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
			{workspace.t('ui.ws.contract.section_source')}
		</h3>
		{#if studio.meta.kind === 'editor'}<FileDrop
				label={workspace.t('ui.ws.contract.word_replace')}
				accept=".docx"
				disabled={studio.busy}
				choose={(f) => void studio.importWord(f)}
			/>{:else}<FileDrop
				label={workspace.t('ui.ws.contract.pdf_replace')}
				accept="application/pdf,.pdf"
				choose={(f) => void studio.choosePdf(f)}
			/>{/if}
	</section>
</div>
