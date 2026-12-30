<script lang="ts">
	import { onMount } from 'svelte';
	import { loadPartyViews } from '#lib/data/parties/directory';
	import { rolesOf } from '#lib/features/contacts/contact-roles';
	import { useWorkspace } from '#lib/workspace.svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import RecipientPlans from './RecipientPlans.svelte';
	let { version }: { version: string } = $props();
	const workspace = useWorkspace();
	let patients = $state<{ value: string; label: string; detail: string }[]>([]),
		recipient = $state(''),
		error = $state('');
	const selected = $derived(patients.find((p) => p.value === recipient));
	onMount(() => {
		void loadPartyViews(workspace)
			.then((rows) => {
				patients = rows
					.filter((p) => !p.party.archived && rolesOf(p).includes('patient'))
					.map((p) => ({ value: p.id, label: p.name, detail: p.contactable.email ?? '' }));
			})
			.catch((e) => (error = workspace.message(e)));
	});
</script>

<div class="grid min-w-0 gap-3">
	<SearchPicker
		value={recipient}
		field={{ label: workspace.t('ui.ws.studio.select'), placeholder: workspace.t('ui.ws.studio.select') }}
		source={{ options: patients }}
		onchange={(value) => (recipient = value)}
	/>
	{#if selected}{#key JSON.stringify([selected.value, version])}<RecipientPlans
				scope="physio"
				recipient={selected.value}
				name={selected.label}
				{version}
			/>{/key}{/if}
	{#if error}<p role="alert">{error}</p>{/if}
</div>
