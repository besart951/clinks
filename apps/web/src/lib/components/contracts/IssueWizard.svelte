<script lang="ts">
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { onMount, untrack } from 'svelte';
	import * as D from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '../common/Choice.svelte';
	import OptionCards from '../common/OptionCards.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { IssueModel, type Recipient } from '#lib/features/contracts/issue.svelte';
	import type { ContractScope } from '@clinks/domain/contracts';
	import RichDocument from './RichDocument.svelte';
	import FieldInput from './FieldInput.svelte';
	let {
		scope,
		recipient,
		close,
		issued,
	}: {
		scope: ContractScope;
		recipient: Recipient;
		close: () => void;
		issued: (result: { id: string; links: { roleKey: string; url: string }[] }, kiosk: boolean) => void;
	} = $props();
	const workspace = useWorkspace(),
		m = untrack(() => new IssueModel(workspace, scope, recipient));
	const deliveries = ['link', 'email', 'kiosk'] as const;
	let adjust = $state(false);
	onMount(() => void m.start());
	async function next(event: SubmitEvent) {
		event.preventDefault();
		if (m.step < 3) {
			if (m.template) m.step++;
			return;
		}
		const result = await m.issue();
		if (result) issued(result, m.delivery === 'kiosk');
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
				<Choice
					label={workspace.t('ui.ws.contract.choose_template')}
					placeholder={workspace.t('ui.ws.contract.choose_template')}
					value={m.templateId}
					options={m.templates.map((t) => ({ value: t.id, label: t.title }))}
					onchange={(id) => void m.select(id)}
					searchable={m.templates.length > 6}
				/>
				{#if !m.templates.length}<p>{workspace.t('ui.ws.contract.templates_empty')}</p>
					<Button
						type="button"
						variant="outline"
						class="min-h-11"
						onclick={async () => {
							await workspace.run(async () => {
								await workspace.contractTemplatesRepo.seed();
								await m.start();
							});
						}}
					>
						{workspace.t('ui.ws.contract.seed')}
					</Button>{/if}
			{:else if m.step === 2 && m.template}
				{#if m.template.kind === 'editor' && m.document}
					<label class="flex min-h-11 items-center gap-2">
						<Switch bind:checked={adjust} />{workspace.t('ui.ws.contract.text_adjust')}
					</label>
					{#if adjust}<RichDocument
							document={m.document}
							onchange={(d) => (m.document = d)}
							fieldCaption={(id) => m.template?.version?.fields.find((x) => x.id === id)?.label ?? id}
						/>{/if}{/if}
				{#each m.signers as s (s.roleKey)}{@const role = m.roleFor(s.roleKey)}
					<fieldset class="grid min-w-0 gap-2 rounded-md border p-3 sm:grid-cols-2">
						<legend class="px-1 text-sm font-semibold">{role.label}</legend>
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
				{#if m.role}<label class="flex min-h-11 items-center gap-2">
						<Switch bind:checked={m.practice} />{workspace.t('ui.ws.contract.practice_now')}
					</label>
					{#if m.practice}<label>
							{workspace.t('ui.ws.contract.place')}<Input class="min-h-11" required bind:value={m.place} />
						</label>
						{#if m.saved}<label class="flex min-h-11 items-center gap-2">
								<Switch bind:checked={m.useSaved} />{workspace.t('ui.ws.contract.saved_signature')}
							</label>{/if}
						{#each m.template.version?.fields.filter((f) => f.roleKey === m.role?.key && (!m.useSaved || f.type !== 'signature')) ?? [] as f (f.id)}<FieldInput
								field={f}
								value={m.practiceValues[f.id]}
								change={(v) => (m.practiceValues[f.id] = v)}
							/>{/each}
					{/if}{/if}
			{:else if m.step === 3}
				<p class="font-medium">{m.template?.title} · {recipient.name}</p>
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
				<Button type="submit" class="min-h-11" disabled={m.working || !m.template}>
					{workspace.t(m.step < 3 ? 'ui.ws.contract.continue' : m.attempt ? 'ui.try_again' : 'ui.ws.contract.issue')}
				</Button>
			</div>
		</form>
	</D.Content>
</D.Root>
