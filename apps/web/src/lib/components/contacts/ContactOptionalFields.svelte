<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import AddFieldMenu from '#lib/components/kit/AddFieldMenu.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import PhoneInput from '#lib/components/common/PhoneInput.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { canSetRole, contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import { groupsFor } from '#lib/features/contacts/contact-labels';
	import type { ContactFormModel } from '#lib/features/contacts/contact-form.svelte';
	import { isDomesticAddress } from '@clinks/domain/address';
	import { formChannels } from '#lib/data/party-writes';
	import { channelLabels, channelInputTypes } from '#lib/features/contacts/contact-points';
	import ContactLabelFields from './ContactLabelFields.svelte';

	let { form }: { form: ContactFormModel } = $props();
	const workspace = useWorkspace();
	const channels = formChannels.map((key) => ({
		key,
		label: channelLabels[key],
		focus: '#c-' + key,
		type: channelInputTypes[key],
	}));
	const choices = [
		{ key: 'birthday', label: 'ui.ws.field.birth_date', focus: '#c-birth' },
		...channels,
		{ key: 'address', label: 'ui.ws.contacts.address', focus: '#c-street' },
		{ key: 'roles', label: 'ui.ws.contact_role.title', focus: '#c-roles button:not(:disabled)' },
		{ key: 'labels', label: 'ui.ws.labels.title', focus: '#c-labels button' },
		{ key: 'notes', label: 'ui.ws.field.notes', focus: '#c-notes' },
	] as const;
	type Field = (typeof choices)[number]['key'];
	const hasLabelGroups = $derived(
		form.catalog &&
			groupsFor(form.catalog, form.roles).some((group) =>
				group.options.some((option) => !option.archived || form.value.labels.includes(option.id)),
			),
	);
	function eligible(key: Field) {
		if (key === 'birthday') return form.value.kind === 'person';
		if (key === 'roles')
			return form.offeredRoles.some((role) => form.roles.includes(role) || canSetRole(workspace, role));
		if (key === 'labels') return hasLabelGroups;
		return true;
	}
	function populated(key: Field) {
		if (key === 'address') return Object.values(form.value.address).some(Boolean);
		if (key === 'roles') return form.roles.some((role) => form.offeredRoles.includes(role));
		if (key === 'labels') return form.value.labels.length > 0;
		return !!form.value[key];
	}
	// Each opening is keyed to the new draft. A cleared input stays mounted while it is being edited.
	let revealed = $state<Field[]>(untrack(() => choices.map((c) => c.key).filter(populated)));
	function shown(key: Field) {
		return revealed.includes(key) || !!form.fields[key === 'address' ? 'address.zip' : key];
	}
	const options = $derived(
		choices
			.filter(({ key }) => eligible(key) && !shown(key))
			.map(({ key, label }) => ({ key, label: workspace.t(label) })),
	);
	async function reveal(key: Field) {
		revealed = [...revealed, key];
		await tick();
		const choice = choices.find((choice) => choice.key === key);
		if (choice) document.querySelector<HTMLElement>(choice.focus)?.focus();
	}
</script>

{#if shown('birthday') && form.value.kind === 'person'}<FormField
		id="c-birth"
		label={workspace.t('ui.ws.field.birth_date')}
		error={form.fields.birthday}
	>
		<Input
			id="c-birth"
			type="date"
			aria-invalid={!!form.fields.birthday}
			aria-describedby={form.fields.birthday ? 'c-birth-error' : undefined}
			value={form.value.birthday ?? ''}
			oninput={(event) => (form.value.birthday = event.currentTarget.value || null)}
		/>
	</FormField>{/if}
{#each channels as { key: channel, label, type } (channel)}
	{#if shown(channel)}
		<FormField id={'c-' + channel} label={workspace.t(label)} error={form.fields[channel]}>
			{#if type === 'tel'}<PhoneInput
					id={'c-' + channel}
					bind:value={form.value[channel]}
					aria-invalid={!!form.fields[channel]}
					aria-describedby={form.fields[channel] ? 'c-' + channel + '-error' : undefined}
				/>{:else}<Input
					id={'c-' + channel}
					{type}
					autocomplete="off"
					autocapitalize="none"
					autocorrect="off"
					spellcheck={false}
					bind:value={form.value[channel]}
					aria-invalid={!!form.fields[channel]}
					aria-describedby={form.fields[channel] ? 'c-' + channel + '-error' : undefined}
				/>{/if}
		</FormField>
	{/if}
{/each}
{#if shown('address')}<div class="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
		<FormField id="c-street" label={workspace.t('ui.ws.field.street')}>
			<Input id="c-street" bind:value={form.value.address.street} autocomplete="off" />
		</FormField>
		<FormField id="c-house-number" label={workspace.t('ui.ws.field.house_number')}>
			<Input id="c-house-number" bind:value={form.value.address.houseNumber} />
		</FormField>
	</div>
	<div class="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
		<FormField id="c-zip" label={workspace.t('ui.ws.field.zip')} error={form.fields['address.zip']}>
			<Input
				id="c-zip"
				bind:value={form.value.address.zip}
				inputmode={isDomesticAddress(form.value.address.country) ? 'numeric' : 'text'}
				autocomplete="off"
				aria-invalid={!!form.fields['address.zip']}
				aria-describedby={form.fields['address.zip'] ? 'c-zip-error' : undefined}
			/>
		</FormField>
		<FormField id="c-city" label={workspace.t('ui.ws.field.city')}>
			<Input id="c-city" bind:value={form.value.address.city} autocomplete="off" />
		</FormField>
	</div>
{/if}
{#if shown('roles') && form.offeredRoles.length > 0}
	<fieldset id="c-roles" class="space-y-2">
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
{#if shown('labels') && hasLabelGroups && form.catalog}
	<div id="c-labels">
		<ContactLabelFields
			catalog={form.catalog}
			labels={form.value.labels}
			roles={form.roles}
			onchange={(labels) => (form.value.labels = labels)}
		/>
	</div>
{/if}

{#if shown('notes')}<FormField id="c-notes" label={workspace.t('ui.ws.field.notes')}>
		<Textarea id="c-notes" rows={3} bind:value={form.value.notes} />
	</FormField>{/if}
<AddFieldMenu {options} onadd={reveal} />
