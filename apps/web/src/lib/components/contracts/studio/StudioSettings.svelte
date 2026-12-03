<script lang="ts">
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
	const ws = $derived(studio.ws),
		uid = $props.id();
	const areas = $derived(contractAreas(ws.session, 'write'));
	const attrs = $derived(studio.version.documentJson?.attrs ?? {});
	const select = 'h-9 rounded-md border border-input bg-background px-2 font-normal';
</script>

<div class="grid gap-6 text-sm">
	<section class="grid gap-3" aria-labelledby="{uid}-template">
		<h3 id="{uid}-template" class="text-xs text-muted-foreground">{ws.t('ui.ws.contract.section_template')}</h3>
		<label class="grid gap-1.5 font-medium">
			{ws.t('ui.ws.contract.scope')}<select class={select} disabled={!studio.isNew} bind:value={studio.meta.scope}>
				{#each areas as a (a)}<option value={a}>{ws.t(scopeLabel(a))}</option>{/each}
			</select>
		</label>
		<label class="grid gap-1.5 font-medium">
			{ws.t('ui.ws.contract.format_kind')}<select
				class={select}
				disabled={!studio.isNew}
				value={studio.meta.kind}
				onchange={(e) => setKind(e.currentTarget.value as 'editor' | 'pdf_overlay')}
			>
				<option value="editor">{ws.t('ui.ws.contract.kind_editor')}</option>
				<option value="pdf_overlay">{ws.t('ui.ws.contract.kind_pdf_overlay')}</option>
			</select>
		</label>
		{#if !studio.isNew}<p class="text-xs text-muted-foreground">{ws.t('ui.ws.contract.fixed_after_save')}</p>{/if}
		<label class="grid gap-1.5 font-medium">
			{ws.t('ui.ws.contract.locale')}<select class={select} bind:value={studio.meta.locale}>
				<option value="de-CH">Deutsch (Schweiz)</option><option value="en-US">English</option>
			</select>
		</label>
	</section>

	<section class="grid gap-3" aria-labelledby="{uid}-delivery">
		<h3 id="{uid}-delivery" class="text-xs text-muted-foreground">{ws.t('ui.ws.contract.section_delivery')}</h3>
		<label class="grid gap-1.5 font-medium">
			{ws.t('ui.ws.contract.expiry')}<Input
				type="number"
				min={1}
				max={720}
				bind:value={studio.meta.defaultExpiryHours}
			/>
		</label>
		<label class="flex items-center gap-2">
			<Switch bind:checked={studio.meta.requireOtp} />{ws.t('ui.ws.contract.otp')}
		</label>
		<label class="flex items-center gap-2">
			<Switch bind:checked={studio.meta.allowRecipientDecline} />{ws.t('ui.ws.contract.decline_allowed')}
		</label>
	</section>

	{#if studio.meta.kind === 'editor'}
		<section class="grid gap-3" aria-labelledby="{uid}-page">
			<h3 id="{uid}-page" class="text-xs text-muted-foreground">{ws.t('ui.ws.contract.section_page')}</h3>
			<label class="flex items-center gap-2">
				<Switch checked={attrs.showLogo === true} onCheckedChange={(on) => layout('showLogo', on)} />{ws.t(
					'ui.ws.contract.logo',
				)}
			</label>
			<label class="grid gap-1.5 font-medium">
				{ws.t('ui.ws.contract.header')}<Input
					value={String(attrs.header ?? '')}
					onchange={(e) => layout('header', e.currentTarget.value)}
				/>
			</label>
			<label class="flex items-center gap-2">
				<Switch checked={attrs.footer !== false} onCheckedChange={(on) => layout('footer', on)} />{ws.t(
					'ui.ws.contract.footer',
				)}
			</label>
			<label class="grid gap-1.5 font-medium">
				{ws.t('ui.ws.contract.margin')}<Input
					type="number"
					min={18}
					max={140}
					value={Number(attrs.margin ?? 48)}
					onchange={(e) => layout('margin', e.currentTarget.valueAsNumber)}
				/>
			</label>
		</section>
	{/if}

	<section class="grid gap-2" aria-labelledby="{uid}-source">
		<h3 id="{uid}-source" class="text-xs text-muted-foreground">{ws.t('ui.ws.contract.section_source')}</h3>
		{#if studio.meta.kind === 'editor'}<FileDrop
				label={ws.t('ui.ws.contract.word_replace')}
				accept=".docx"
				disabled={studio.busy}
				choose={(f) => void studio.importWord(f)}
			/>{:else}<FileDrop
				label={ws.t('ui.ws.contract.pdf_replace')}
				accept="application/pdf,.pdf"
				choose={(f) => void studio.choosePdf(f)}
			/>{/if}
	</section>
</div>
