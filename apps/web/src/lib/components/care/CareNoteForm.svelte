<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { confirmDiscard, type ConfirmRequest } from '#lib/state/confirmation';
	import { soapFields, type SoapField } from '#lib/components/kit/SoapNote.svelte';
	import type { ClientFileModel } from '#lib/features/spitex/client-file.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ReportPrompt from './ReportPrompt.svelte';

	let { model, labels, close }: { model: ClientFileModel; labels: Record<SoapField, string>; close: () => void } =
		$props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const fields = $state<Record<SoapField, HTMLTextAreaElement | null>>({
		subjective: null,
		objective: null,
		assessment: null,
		plan: null,
	});
	let confirm = $state<ConfirmRequest | null>(null);
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!model.busy && workspace.session.can('spitex.write') && (await model.addNote())) close();
	}
	function discard() {
		for (const key of soapFields) model.draft[key] = '';
		close();
	}
	function cancel() {
		if (soapFields.some((key) => model.draft[key].trim())) confirm = confirmDiscard(workspace, discard);
		else discard();
	}
</script>

<form
	method="post"
	aria-label={workspace.t('ui.ws.spitex.new_note')}
	class="bg-sunken mb-2 grid gap-2 rounded-lg border p-3"
	onsubmit={submit}
>
	{#each soapFields as field (field)}
		<div class="grid min-w-0 gap-1">
			<div class="flex flex-wrap items-center justify-between gap-x-1">
				<label for={uid + field} class="text-muted-foreground text-xs font-medium">{labels[field]}</label>
				<ReportPrompt field={fields[field]} label={labels[field]} disabled={model.busy} />
			</div>
			<Textarea
				id={uid + field}
				rows={2}
				class="bg-field min-h-0"
				bind:ref={fields[field]}
				bind:value={model.draft[field]}
				readonly={model.busy}
				{@attach (node) => {
					if (field === 'subjective') node.focus();
				}}
			/>
		</div>
	{/each}
	<div class="flex justify-end gap-2">
		<Button variant="ghost" size="sm" type="button" disabled={model.busy} onclick={cancel}>
			{workspace.t('ui.ws.cancel')}
		</Button>
		<Button size="sm" type="submit" disabled={model.busy}>{workspace.t('ui.save')}</Button>
	</div>
</form>
<ConfirmDialog bind:request={confirm} />
