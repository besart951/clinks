<script lang="ts">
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
	const workspace = $derived(studio.workspace),
		uid = $props.id();
	const areas = $derived(contractAreas(workspace.session, 'write'));
	const attrs = $derived(studio.version.documentJson?.attrs ?? {});
</script>

<div class="grid gap-6 text-sm">
	<section class="grid gap-3" aria-labelledby="{uid}-template">
		<h3 id="{uid}-template" class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.section_template')}</h3>
		<div class="grid gap-1.5">
			<span id="{uid}-scope" class="font-medium">{workspace.t('ui.ws.contract.scope')}</span>
			<Choice
				label={workspace.t('ui.ws.contract.scope')}
				disabled={!studio.isNew}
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
				label={workspace.t('ui.ws.contract.format_kind')}
				disabled={!studio.isNew}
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
				label={workspace.t('ui.ws.contract.locale')}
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
		<h3 id="{uid}-delivery" class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.section_delivery')}</h3>
		<label class="grid gap-1.5 font-medium">
			{workspace.t('ui.ws.contract.expiry')}<Input
				type="number"
				min={1}
				max={720}
				bind:value={studio.meta.defaultExpiryHours}
			/>
		</label>
		<label class="flex items-center gap-2">
			<Switch bind:checked={studio.meta.requireOtp} />{workspace.t('ui.ws.contract.otp')}
		</label>
		<label class="flex items-center gap-2">
			<Switch bind:checked={studio.meta.allowRecipientDecline} />{workspace.t('ui.ws.contract.decline_allowed')}
		</label>
	</section>

	{#if studio.meta.kind === 'editor'}
		<section class="grid gap-3" aria-labelledby="{uid}-page">
			<h3 id="{uid}-page" class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.section_page')}</h3>
			<label class="flex items-center gap-2">
				<Switch checked={attrs.showLogo === true} onCheckedChange={(on) => layout('showLogo', on)} />{workspace.t(
					'ui.ws.contract.logo',
				)}
			</label>
			<label class="grid gap-1.5 font-medium">
				{workspace.t('ui.ws.contract.header')}<Input
					value={String(attrs.header ?? '')}
					onchange={(e) => layout('header', e.currentTarget.value)}
				/>
			</label>
			<label class="flex items-center gap-2">
				<Switch checked={attrs.footer !== false} onCheckedChange={(on) => layout('footer', on)} />{workspace.t(
					'ui.ws.contract.footer',
				)}
			</label>
			<label class="grid gap-1.5 font-medium">
				{workspace.t('ui.ws.contract.margin')}<Input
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
		<h3 id="{uid}-source" class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.section_source')}</h3>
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
