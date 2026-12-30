<!-- A doctor's prescription for the patient: who prescribed what, the tariff, how many sessions and how long. -->
<script lang="ts">
	import { physioTariffs } from '@clinks/domain/physio';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { PrescriptionForm } from '#lib/features/physio/prescription-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Start the form with `form.start(…)`, then open the dialog. */
	let { open = $bindable(false), form }: { open?: boolean; form: PrescriptionForm } = $props();
	const workspace = useWorkspace();

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (await form.save()) open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>
				{form.original ? workspace.t('ui.ws.physio.edit_prescription') : workspace.t('ui.ws.physio.new_prescription')}
			</Dialog.Title>
		</Dialog.Header>
		<form id="prescription-form" class="@container space-y-3" onsubmit={save} novalidate>
			<FormField id="p-doctor" label={workspace.t('ui.ws.physio.doctor')} feedback={{ error: form.fields.doctor }}>
				<Input id="p-doctor" bind:value={form.value.doctor} aria-invalid={!!form.fields.doctor} />
			</FormField>
			<FormField
				id="p-diagnosis"
				label={workspace.t('ui.ws.physio.diagnosis')}
				feedback={{ error: form.fields.diagnosis }}
			>
				<Input id="p-diagnosis" bind:value={form.value.diagnosis} aria-invalid={!!form.fields.diagnosis} />
			</FormField>
			<div class="grid gap-3 @min-[19rem]:grid-cols-2">
				<FormField id="p-tariff" label={workspace.t('ui.ws.physio.tariff_label')}>
					<Choice
						field={{ id: 'p-tariff' }}
						bind:value={form.value.tariff}
						options={physioTariffs.map((tariff) => ({
							value: tariff,
							label: workspace.t('ui.ws.physio.tariff', { tariff }),
						}))}
					/>
				</FormField>
				<FormField
					id="p-sessions"
					label={workspace.t('ui.ws.physio.sessions')}
					feedback={{ error: form.fields.sessionsPrescribed }}
				>
					<Input id="p-sessions" type="number" min="1" max="36" bind:value={form.value.sessionsPrescribed} />
				</FormField>
				<FormField id="p-issued" label={workspace.t('ui.ws.physio.issued_on')}>
					<Input id="p-issued" type="date" bind:value={form.value.issuedOn} />
				</FormField>
				<FormField id="p-valid" label={workspace.t('ui.ws.physio.valid_until_label')}>
					<Input id="p-valid" type="date" bind:value={form.value.validUntil} />
				</FormField>
			</div>
		</form>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (open = false)}>{workspace.t('ui.ws.cancel')}</Button><Button
				type="submit"
				form="prescription-form"
				disabled={form.busy}
			>
				{workspace.t('ui.save')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
