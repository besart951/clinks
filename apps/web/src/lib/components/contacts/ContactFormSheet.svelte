<script lang="ts">
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import { ContactFormModel } from '#lib/features/contacts/contact-form.svelte';
	import type { Party } from '@clinks/domain/party';
	import type { PartyRole } from '@clinks/domain/party-roles';
	import type { PartyView } from '#lib/data/parties';
	import type { PartyFormValue } from '#lib/data/party-writes';
	import { isPartyKind } from '@clinks/domain/party';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { canSetRole, contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import ContactLabelFields from './ContactLabelFields.svelte';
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
		const created = !form.editing;
		const saved = await form.save();
		if (!saved) return;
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
						<Input id="c-first" bind:value={form.value.firstName} autocomplete="off" />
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
				<div class="grid grid-cols-2 gap-3">
					<FormField id="c-birth" label={workspace.t('ui.ws.field.birth_date')}>
						<Input
							id="c-birth"
							type="date"
							value={form.value.birthday ?? ''}
							oninput={(event) => (form.value.birthday = event.currentTarget.value || null)}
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
			<div class="grid gap-3 sm:grid-cols-2">
				<FormField id="c-email" label={workspace.t('ui.email')} error={form.fields.email}>
					<Input id="c-email" type="email" bind:value={form.value.email} aria-invalid={!!form.fields.email} />
				</FormField>
				<FormField id="c-phone" label={workspace.t('ui.ws.field.phone')} error={form.fields.phone}>
					<Input id="c-phone" type="tel" bind:value={form.value.phone} aria-invalid={!!form.fields.phone} />
				</FormField>
			</div>
			<div class="grid grid-cols-[1fr_6rem] gap-3">
				<FormField id="c-street" label={workspace.t('ui.ws.field.street')}>
					<Input id="c-street" bind:value={form.value.address.street} autocomplete="address-line1" />
				</FormField>
				<FormField id="c-house-number" label={workspace.t('ui.ws.field.house_number')}>
					<Input id="c-house-number" bind:value={form.value.address.houseNumber} />
				</FormField>
			</div>
			<div class="grid grid-cols-[7rem_1fr] gap-3">
				<FormField id="c-zip" label={workspace.t('ui.ws.field.zip')} error={form.fields['address.zip']}>
					<Input
						id="c-zip"
						bind:value={form.value.address.zip}
						inputmode="numeric"
						autocomplete="postal-code"
						aria-invalid={!!form.fields['address.zip']}
					/>
				</FormField>
				<FormField id="c-city" label={workspace.t('ui.ws.field.city')}>
					<Input id="c-city" bind:value={form.value.address.city} autocomplete="address-level2" />
				</FormField>
			</div>
			{#if form.offeredRoles.length > 0}
				<fieldset class="space-y-2">
					<legend class="text-sm font-medium">{workspace.t('ui.ws.contact_role.title')}</legend>
					<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.contact_role.hint')}</p>
					<div class="flex flex-wrap gap-x-5 gap-y-2">
						{#each form.offeredRoles as role (role)}
							<label class="flex items-center gap-2 text-sm">
								<Switch
									checked={form.roles.includes(role)}
									disabled={!canSetRole(workspace, role)}
									onCheckedChange={(on) => form.toggleRole(role, on)}
								/>
								{workspace.t(contactRoleLabels[role])}
							</label>
						{/each}
					</div>
				</fieldset>
			{/if}
			{#if form.catalog}
				<ContactLabelFields
					catalog={form.catalog}
					labels={form.value.labels}
					roles={form.roles}
					onchange={(labels) => (form.value.labels = labels)}
				/>
			{/if}
			<FormField id="c-notes" label={workspace.t('ui.ws.field.notes')}>
				<Textarea id="c-notes" rows={3} bind:value={form.value.notes} />
			</FormField>
		</form>
		<Sheet.Footer class="flex-row flex-wrap justify-end">
			<Button variant="outline" onclick={() => requestClose(false)}>{workspace.t('ui.ws.cancel')}</Button>
			<Button type="submit" form="contact-form" disabled={form.busy}>{workspace.t('ui.save')}</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
<ConfirmDialog bind:request={confirm} />
