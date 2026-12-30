<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { countryCodes } from '@clinks/domain/countries';
	import type { EmploymentId } from '@clinks/domain/ids';
	import type { PartyView } from '#lib/data/parties/directory';
	import { employmentRows } from '#lib/features/contacts/contact-employments';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import AddFieldMenu from '#lib/components/kit/AddFieldMenu.svelte';

	type Field = 'label' | 'extra' | 'country' | 'employmentId';
	type Details = {
		context: string;
		label?: string;
		extra?: string;
		country?: string;
		employmentId?: EmploymentId | null;
	};
	let {
		entry,
		draft = $bindable(),
		contact,
		parties,
	}: {
		entry: { kind: 'point' } | { kind: 'address'; countryError?: string; onCountryChange?: () => void };
		draft: Details;
		contact: PartyView;
		parties: readonly PartyView[];
	} = $props();
	const kind = $derived(entry.kind);
	const countryError = $derived(entry.kind === 'address' ? entry.countryError : undefined);
	const workspace = useWorkspace();
	const uid = $props.id();
	const labels = {
		label: 'ui.ws.entry.label',
		extra: 'ui.ws.entry.extra',
		country: 'ui.ws.entry.country',
		employmentId: 'ui.ws.entry.employment',
	} as const;
	const jobs = $derived(contact.party.kind === 'person' ? employmentRows(contact, parties) : []);
	const fields = $derived.by(() => {
		const keys: Field[] = kind === 'point' ? ['label'] : ['extra', 'country'];
		if (jobs.length && draft.context === 'business') keys.push('employmentId');
		return keys;
	});
	let visible = $state<Field[]>(
		untrack(() => {
			const keys: Field[] = [];
			if (draft.label) keys.push('label');
			if (draft.extra) keys.push('extra');
			if (draft.country && draft.country !== 'CH') keys.push('country');
			if (draft.employmentId) keys.push('employmentId');
			return keys;
		}),
	);
	const countries = $derived.by(() => {
		const names = new Intl.DisplayNames(workspace.i18n.locale, { type: 'region' });
		return countryCodes
			.map((value) => ({ value, label: `${names.of(value)} (${value})`, keywords: value }))
			.sort((a, b) => a.label.localeCompare(b.label, workspace.i18n.locale));
	});
	async function reveal(key: Field) {
		visible = [...visible, key];
		await tick();
		document.getElementById(`${uid}-${key}`)?.focus();
	}
</script>

{#each fields.filter((key) => visible.includes(key)) as key (key)}
	<FormField
		class="min-w-0"
		id="{uid}-{key}"
		label={workspace.t(labels[key])}
		feedback={{ error: key === 'country' ? countryError : undefined }}
	>
		{#if key === 'country'}
			<Choice
				field={{ id: `${uid}-${key}`, invalid: !!countryError }}
				value={draft.country || 'CH'}
				options={countries}
				onchange={(value) => {
					draft.country = value;
					if (entry.kind === 'address') entry.onCountryChange?.();
				}}
			/>
		{:else if key === 'employmentId'}
			<Choice
				field={{ id: `${uid}-${key}`, searchable: true }}
				value={draft.employmentId ?? 'general'}
				options={[
					{ value: 'general', label: workspace.t('ui.ws.entry.unassigned_employment') },
					...jobs.map(({ employment, other }) => ({
						value: employment.id,
						label: [other?.name ?? '…', employment.roleTitle].filter(Boolean).join(' · '),
					})),
				]}
				onchange={(value) => {
					draft.employmentId = jobs.find(({ employment }) => employment.id === value)?.employment.id ?? null;
				}}
			/>
		{:else if key === 'label'}
			<Input id="{uid}-{key}" bind:value={draft.label} autocomplete="off" maxlength={200} />
		{:else}
			<Input id="{uid}-{key}" bind:value={draft.extra} autocomplete="off" maxlength={200} />
		{/if}
	</FormField>
{/each}
<AddFieldMenu
	options={fields.filter((key) => !visible.includes(key)).map((key) => ({ key, label: workspace.t(labels[key]) }))}
	onadd={reveal}
/>
