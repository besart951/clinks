<script lang="ts">
	import IssueTerms from './IssueTerms.svelte';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import { onMount, untrack } from 'svelte';
	import * as D from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import OptionCards from '../common/OptionCards.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { IssueModel, type Recipient } from '#lib/features/contracts/issue.svelte';
	import type { ContractScope } from '@clinks/domain/contracts';
	import RichDocument from './RichDocument.svelte';
	import TemplatePicker from './TemplatePicker.svelte';
	import FieldInput from './FieldInput.svelte';
	let {
		scope,
		recipient,
		close,
		issued,
	}: {
		scope: ContractScope;
		recipient: Recipient & { pending?: string[] };
		close: () => void;
		issued: (
			result: { id: string; links: { roleKey: string; url: string }[] },
			kiosk: boolean,
			pending: string[],
		) => void;
	} = $props();
	const workspace = useWorkspace(),
		m = untrack(() => new IssueModel(workspace, scope, recipient));
	const deliveries = ['link', 'email', 'kiosk'] as const;
	let adjust = $state(false);
	onMount(() => void m.start(recipient.pending));
	async function next(event: SubmitEvent) {
		event.preventDefault();
		if (m.step === 1) {
			await m.review();
			return;
		}
		if (m.step === 2) {
			if (m.checkTerms()) m.step = 3;
			return;
		}
		const result = await m.issue();
		if (result) issued(result, m.delivery === 'kiosk', m.batch?.slice(1) ?? []);
	}
</script>

<D.Root
	open
	onOpenChange={(v) => {
		if (!v && !m.working) close();
	}}
>
	<D.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[90dvh] min-w-0 overflow-y-auto sm:max-w-3xl">
		<D.Header>
			<D.Title>{workspace.t('ui.ws.contract.new')}</D.Title><D.Description>
				{m.step} / 3 · {workspace.t(
					['ui.ws.contract.choose_template', 'ui.ws.contract.review', 'ui.ws.contract.delivery'][m.step - 1],
				)}
			</D.Description>
		</D.Header>
		<form class="grid min-w-0 gap-4" onsubmit={next}>
			{#if m.step === 1}
				{#if m.templates.length > 1}
					<Button
						type="button"
						variant="outline"
						class="min-h-11"
						aria-pressed={!!m.batch}
						onclick={() => m.togglePackage()}
					>
						{workspace.t(scope === 'hr' ? 'ui.ws.contract.package_hr' : 'ui.ws.contract.package')}
					</Button>
				{/if}
				{#if m.batch}
					<fieldset class="grid min-w-0 divide-y">
						<legend class="mb-2 text-sm text-muted-foreground">{workspace.t('ui.ws.contract.package_info')}</legend>
						{#each m.templates as template (template.id)}
							<label class="flex min-h-12 items-center gap-3 text-sm">
								<Checkbox
									checked={m.batch.includes(template.id)}
									onCheckedChange={(checked) => {
										if (m.batch)
											m.batch = checked ? [...m.batch, template.id] : m.batch.filter((id) => id !== template.id);
									}}
								/>
								<span class="min-w-0 [overflow-wrap:anywhere]">{template.title} · {template.locale}</span>
							</label>
						{/each}
					</fieldset>
				{:else}
					<TemplatePicker templates={m.templates} value={m.templateId} onchange={(id) => void m.select(id)} />
				{/if}
				{#if !m.loading && !m.templates.length && scope !== 'finance'}<p>
						{workspace.t('ui.ws.contract.templates_empty')}
					</p>
					<Button type="button" variant="outline" class="min-h-11" onclick={() => void m.install()}>
						{workspace.t('ui.ws.contract.seed')}
					</Button>{/if}
			{:else if m.step === 2 && m.template}
				<h3 class="text-sm font-semibold [overflow-wrap:anywhere]">{m.template.title}</h3>
				{#if m.template.kind === 'editor' && m.document}
					<SwitchRow label={workspace.t('ui.ws.contract.text_adjust')} bind:checked={adjust} />
					{#if adjust}<RichDocument
							content={{ document: m.document }}
							onchange={(d) => (m.document = d)}
							fields={{ caption: (id) => m.template?.version?.fields.find((x) => x.id === id)?.label ?? id }}
						/>{/if}{/if}
				{#if m.termKeys.length}<IssueTerms model={m} />{/if}
				{#each m.signers as s (s.roleKey)}{@const role = m.roleFor(s.roleKey)}
					<fieldset class="grid min-w-0 gap-2 rounded-md border p-3 sm:grid-cols-2">
						<legend class="px-1 text-sm font-semibold">{role.label}</legend>
						{#if role.key === 'representative'}<p class="text-sm sm:col-span-2">
								{workspace.t('ui.ws.contract.representative')}
							</p>{/if}
						<label class="grid gap-1 text-sm">
							{workspace.t('ui.ws.contract.name')}<Input
								class="min-h-11"
								bind:value={s.signerName}
								required={role.required}
								maxlength={160}
							/>
						</label>
						<label class="grid gap-1 text-sm">
							{workspace.t('ui.ws.contract.email')}<Input
								class="min-h-11"
								type="email"
								bind:value={s.signerEmail}
								required={m.template.requireOtp && role.kind === 'external' && role.required}
							/>
						</label>
					</fieldset>{/each}
				{#if m.role}<SwitchRow label={workspace.t('ui.ws.contract.practice_now')} bind:checked={m.practice} />
					{#if m.practice}<label>
							{workspace.t('ui.ws.contract.place')}<Input class="min-h-11" required bind:value={m.place} />
						</label>
						{#if m.saved}<SwitchRow
								label={workspace.t('ui.ws.contract.saved_signature')}
								bind:checked={m.useSaved}
							/>{/if}
						{#each m.template.version?.fields.filter((f) => f.roleKey === m.role?.key && (!m.useSaved || f.type !== 'signature')) ?? [] as f (f.id)}<FieldInput
								field={f}
								edit={{ value: m.practiceValues[f.id], onchange: (v) => (m.practiceValues[f.id] = v) }}
							/>{/each}
					{/if}{/if}
			{:else if m.step === 3}
				<p class="font-medium">{m.template?.title} · {recipient.name}</p>
				{#if m.termKeys.length}<IssueTerms model={m} review />{/if}
				<OptionCards
					value={m.delivery}
					onchange={(delivery) => {
						const chosen = deliveries.find((candidate) => candidate === delivery);
						if (chosen) m.delivery = chosen;
					}}
					group={{
						legend: workspace.t('ui.ws.contract.delivery'),
						legendHidden: true,
						disabled: !!m.attempt,
						options: deliveries.map((delivery) => ({
							value: delivery,
							title: workspace.t(`ui.ws.contract.delivery_${delivery}`),
						})),
					}}
				/>
			{/if}
			{#if m.error}<p class="text-destructive" role="alert">{m.error}</p>{/if}
			<div class="flex flex-wrap justify-end gap-2">
				{#if m.step > 1}<Button
						type="button"
						class="min-h-11"
						variant="outline"
						disabled={m.working || !!m.attempt}
						onclick={() => m.step--}
					>
						{workspace.t('ui.ws.contract.back')}
					</Button>{/if}
				<Button type="submit" class="min-h-11" disabled={m.working || (!m.template && !m.batch)}>
					{workspace.t(m.step < 3 ? 'ui.ws.contract.continue' : m.attempt ? 'ui.try_again' : 'ui.ws.contract.issue')}
				</Button>
			</div>
		</form>
	</D.Content>
</D.Root>
