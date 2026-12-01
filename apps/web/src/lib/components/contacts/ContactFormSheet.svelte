<script lang="ts">
	import { tick } from 'svelte';
	import ContactOptionalFields from './ContactOptionalFields.svelte';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import FormField from '#lib/components/common/FormField.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import { ContactFormModel } from '#lib/features/contacts/contact-form.svelte';
	import type { Party } from '@clinks/domain/party';
	import type { PartyRole } from '@clinks/domain/party-roles';
	import type { PartyView } from '#lib/data/parties';
	import type { PartyFormValue } from '#lib/data/party-writes';
	import { isPartyKind } from '@clinks/domain/party';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** `created` tells a new contact from an edited one. */
	let { onSaved }: { onSaved?: (contact: Party, created: boolean) => void } = $props();

	const workspace = useWorkspace();
	const form = new ContactFormModel(workspace);
	let confirm = $state<ConfirmRequest | null>(null);
	let open = $state(false);

	/** Opens the sheet to create a contact (`null`) or edit an existing one. */
	export function show(contact: PartyView | null, preset: Partial<PartyFormValue> = {}, roles: PartyRole[] = []) {
		form.start(contact, preset, roles);
		open = true;
	}

	function requestClose(next: boolean) {
		if (next) return;
		if (!form.dirty) {
			open = false;
			return;
		}
		confirm = {
			title: workspace.t('ui.ws.unsaved.title'),
			description: workspace.t('ui.ws.unsaved.text'),
			confirmLabel: workspace.t('ui.ws.unsaved.discard'),
			destructive: true,
			onConfirm: () => {
				open = false;
			},
		};
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const element = event.currentTarget as HTMLFormElement;
		const created = !form.editing;
		const saved = await form.save();
		if (!saved) {
			await tick();
			element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		open = false;
		onSaved?.(saved, created);
	}
</script>

<Sheet.Root {open} onOpenChange={requestClose}>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full overflow-y-auto sm:max-w-lg">
		<Sheet.Header>
			<Sheet.Title>
				{form.editing ? workspace.t('ui.ws.contacts.edit') : workspace.t('ui.ws.command.new_contact')}
			</Sheet.Title>
			<Sheet.Description>{workspace.t('ui.ws.contacts.form_text')}</Sheet.Description>
		</Sheet.Header>
		<form id="contact-form" class="space-y-4 px-4" onsubmit={submit} novalidate>
			<!-- A person stays a person: the kind is chosen once, with the new contact. -->
			{#if !form.editing}
				<Tabs.Root value={form.value.kind} onValueChange={(kind) => isPartyKind(kind) && (form.value.kind = kind)}>
					<Tabs.List class="w-full">
						<Tabs.Trigger value="person">{workspace.t('ui.ws.contacts.kind_person')}</Tabs.Trigger>
						<Tabs.Trigger value="organization">{workspace.t('ui.ws.contacts.kind_company')}</Tabs.Trigger>
					</Tabs.List>
				</Tabs.Root>
			{/if}
			{#if form.value.kind === 'person'}
				<div class="grid grid-cols-2 gap-3">
					<FormField id="c-first" label={workspace.t('ui.ws.field.first_name')} error={form.fields.firstName}>
						<Input
							id="c-first"
							aria-invalid={!!form.fields.firstName}
							bind:value={form.value.firstName}
							autocomplete="off"
						/>
					</FormField>
					<FormField id="c-last" label={workspace.t('ui.ws.field.last_name')} error={form.fields.lastName}>
						<Input
							id="c-last"
							bind:value={form.value.lastName}
							aria-invalid={!!form.fields.lastName}
							autocomplete="off"
						/>
					</FormField>
				</div>
			{:else}
				<FormField id="c-company" label={workspace.t('ui.ws.field.company')} error={form.fields.organizationName}>
					<Input
						id="c-company"
						bind:value={form.value.organizationName}
						aria-invalid={!!form.fields.organizationName}
					/>
				</FormField>
			{/if}
			{#key form.value}<ContactOptionalFields {form} />{/key}
		</form>
		<Sheet.Footer class="flex-row flex-wrap justify-end">
			<Button variant="outline" onclick={() => requestClose(false)}>{workspace.t('ui.ws.cancel')}</Button>
			<Button type="submit" form="contact-form" disabled={form.busy}>{workspace.t('ui.save')}</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
<ConfirmDialog bind:request={confirm} />
