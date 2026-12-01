<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import type { PatientContractsModel } from '#lib/features/physio/patient-contracts.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model, patientName }: { model: PatientContractsModel; patientName: string } = $props();
	const workspace = useWorkspace();
	const id = $props.id();
	function close() {
		if (!model.busy) model.draft = null;
	}
	const choices = $derived([
		{ value: 'blank', label: workspace.t('ui.ws.physio_contract.blank') },
		...(model.templates.data ?? []).map(({ id, title }) => ({ value: id, label: title })),
	]);
	const hasEditedText = $derived.by(() => {
		const draft = model.draft;
		if (!draft) return false;
		const original = model.templates.data?.find((t) => t.id === draft.source);
		return draft.text.title !== (original?.title ?? '') || draft.text.body !== (original?.body ?? '');
	});
</script>

<Dialog.Root
	open={model.draft !== null}
	onOpenChange={(open) => {
		if (!open) close();
	}}
>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
		{#if model.draft}
			{@const draft = model.draft}
			<Dialog.Header>
				<Dialog.Title>
					{workspace.t(
						draft.kind === 'agreement'
							? 'ui.ws.physio_contract.new'
							: draft.original
								? 'ui.ws.physio_contract.edit_template'
								: 'ui.ws.physio_contract.new_template',
					)}
				</Dialog.Title>
				<Dialog.Description>
					{draft.kind === 'agreement'
						? workspace.t('ui.ws.physio_contract.freeze_help', { patient: patientName })
						: workspace.t('ui.ws.physio_contract.template_help')}
				</Dialog.Description>
			</Dialog.Header>
			<form
				{id}
				class="grid gap-4"
				onsubmit={(event) => {
					event.preventDefault();
					void model.save();
				}}
			>
				<fieldset disabled={model.busy || !!draft.attempt} class="grid min-w-0 gap-4">
					{#if draft.kind === 'agreement' && choices.length > 1 && !hasEditedText}
						<FormField id={id + '-source'} label={workspace.t('ui.ws.physio_contract.template')}>
							<Choice
								id={id + '-source'}
								options={choices}
								value={draft.source || 'blank'}
								onchange={(value) => model.useTemplate(value === 'blank' ? '' : value)}
							/>
						</FormField>
					{/if}
					<FormField id={id + '-title'} label={workspace.t('ui.ws.physio_contract.title')}>
						<Input id={id + '-title'} maxlength={120} required bind:value={draft.text.title} />
					</FormField>
					<FormField id={id + '-body'} label={workspace.t('ui.ws.physio_contract.body')}>
						<Textarea id={id + '-body'} maxlength={16000} rows={9} required bind:value={draft.text.body} />
					</FormField>
				</fieldset>
				{#if model.error}<p class="text-destructive text-sm" role="alert">{model.error}</p>{/if}
			</form>
			<Dialog.Footer>
				<Button variant="outline" disabled={model.busy} onclick={close}>{workspace.t('ui.ws.cancel')}</Button>
				<Button type="submit" form={id} disabled={model.busy}>
					{workspace.t(
						draft.attempt && !model.busy
							? 'ui.try_again'
							: draft.kind === 'agreement'
								? 'ui.ws.physio_contract.issue'
								: 'ui.save',
					)}
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
