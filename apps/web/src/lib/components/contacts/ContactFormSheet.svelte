<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import PatientReferrerField from './PatientReferrerField.svelte';
	import ContactOptionalFields from './ContactOptionalFields.svelte';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import FormField from '#lib/components/common/FormField.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { confirmDiscard, type ConfirmRequest } from '#lib/state/confirmation';
	import { ContactFormModel } from '#lib/features/contacts/contact-form.svelte';
	import type { Party } from '@clinks/domain/party';
	import type { PartyView } from '#lib/data/parties/directory';
	import type { PartyFormValue } from '#lib/data/parties/form';
	import { isPartyKind } from '@clinks/domain/party';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** `created` tells a new contact from an edited one. */
	let { onSaved }: { onSaved?: (contact: Party, created: boolean) => void } = $props();

	const workspace = useWorkspace();
	const form = new ContactFormModel(workspace);
	let confirm = $state<ConfirmRequest | null>(null);
	let open = $state(false);
	onDestroy(() => form.close());
	function close() {
		open = false;
		form.close();
	}

	/** Opens the sheet to create a contact (`null`) or edit an existing one. */
	export function show(
		contact: PartyView | null,
		preset: Partial<PartyFormValue> = {},
		careRole: 'patient' | 'client' | null = null,
	) {
		form.start(contact, preset, careRole);
		open = true;
	}

	function requestClose(next: boolean) {
		if (next || form.busy) return;
		if (!form.dirty) {
			close();
			return;
		}
		confirm = confirmDiscard(workspace, close);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (form.busy) return;
		const draft = form.value;
		const element = event.currentTarget as HTMLFormElement;
		const created = !form.editing;
		const saved = await form.save();
		if (draft !== form.value) return;
		if (!saved) {
			await tick();
			element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		close();
		onSaved?.(saved, created);
	}
</script>

<Sheet.Root bind:open={() => open, requestClose}>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full overflow-y-auto sm:max-w-lg">
		<Sheet.Header class="max-md:border-b">
			<Sheet.Title class="max-md:text-lg max-md:font-semibold">
				{#if form.careRole === 'patient'}{workspace.t('ui.ws.physio.new_patient')}
				{:else if form.careRole === 'client'}{workspace.t('ui.ws.spitex.new_client')}
				{:else}{form.editing ? workspace.t('ui.ws.contacts.edit') : workspace.t('ui.ws.command.new_contact')}{/if}
			</Sheet.Title>
			<Sheet.Description>
				{workspace.t(form.careRole ? 'ui.ws.contacts.care_create' : 'ui.ws.contacts.form_text')}
			</Sheet.Description>
		</Sheet.Header>
		<form
			id="contact-form"
			aria-busy={form.busy}
			inert={form.busy}
			class="space-y-4 px-4"
			onsubmit={submit}
			oninput={() => form.clearResolvedErrors()}
			onfocusout={() => form.clearResolvedErrors()}
			novalidate
		>
			<!-- A person stays a person: the kind is chosen once, with the new contact. -->
			{#if !form.editing && !form.careRole}
				<Tabs.Root value={form.value.kind} onValueChange={(kind) => isPartyKind(kind) && form.setKind(kind)}>
					<Tabs.List class="mobile-segments w-full">
						<Tabs.Trigger value="person">{workspace.t('ui.ws.contacts.kind_person')}</Tabs.Trigger>
						<Tabs.Trigger value="organization">{workspace.t('ui.ws.contacts.kind_company')}</Tabs.Trigger>
					</Tabs.List>
				</Tabs.Root>
			{/if}
			{#if form.value.kind === 'person'}
				<div class="grid gap-3 min-[24rem]:grid-cols-2">
					<FormField
						id="c-first"
						label={workspace.t('ui.ws.field.first_name')}
						feedback={{ error: form.fields.firstName }}
					>
						<Input
							id="c-first"
							aria-invalid={!!form.fields.firstName}
							aria-describedby={form.fields.firstName ? 'c-first-error' : undefined}
							bind:value={form.value.firstName}
							autocomplete="off"
						/>
					</FormField>
					<FormField
						id="c-last"
						label={workspace.t('ui.ws.field.last_name')}
						feedback={{ error: form.fields.lastName }}
					>
						<Input
							id="c-last"
							bind:value={form.value.lastName}
							aria-invalid={!!form.fields.lastName}
							aria-describedby={form.fields.lastName ? 'c-last-error' : undefined}
							autocomplete="off"
						/>
					</FormField>
				</div>
			{:else}
				<FormField
					id="c-company"
					label={workspace.t('ui.ws.field.company')}
					feedback={{ error: form.fields.organizationName }}
				>
					<Input
						id="c-company"
						bind:value={form.value.organizationName}
						aria-invalid={!!form.fields.organizationName}
						aria-describedby={form.fields.organizationName ? 'c-company-error' : undefined}
					/>
				</FormField>
			{/if}
			{#if form.catalogError}<p role="alert" class="text-destructive text-sm">{form.catalogError}</p>{/if}
			{#if form.careRole === 'patient'}<PatientReferrerField {form} />{/if}
			{#key form.value}<ContactOptionalFields {form} />{/key}
		</form>
		<Sheet.Footer class="flex-row flex-wrap justify-end max-md:border-t max-md:[&_button]:flex-1">
			<Button variant="outline" onclick={() => requestClose(false)}>{workspace.t('ui.ws.cancel')}</Button>
			<Button type="submit" form="contact-form" disabled={form.busy}>{workspace.t('ui.save')}</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
<ConfirmDialog bind:request={confirm} />
