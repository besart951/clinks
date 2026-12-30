<script lang="ts">
	import { tick } from 'svelte';
	import { careAccess } from '#lib/features/contacts/care-access';
	import { sessionRoleCheck, type PartyView } from '#lib/data/parties/directory';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { ahvField, insuranceFields, savePatientField, type CareFacet } from '#lib/features/contacts/care-fields';
	import { rolesOf } from '#lib/features/contacts/contact-roles';
	import Segments from '#lib/components/common/Segments.svelte';
	import AttributeList from '#lib/components/kit/AttributeList.svelte';
	import ContactCard from './ContactCard.svelte';
	let { contact }: { contact: PartyView } = $props();
	const workspace = useWorkspace();
	const text = { t: workspace.t.bind(workspace), date: (v: string) => workspace.i18n.date(v) };
	const check = sessionRoleCheck(workspace);
	const areas: CareFacet[] = ['client', 'patient'];
	const mode = (facet: CareFacet) => careAccess(rolesOf(contact), facet, check);
	const visible = (facet: CareFacet) => mode(facet) !== 'hidden';
	const available = $derived(areas.filter(visible));
	let selected = $state<CareFacet>('client');
	const current = $derived(available.includes(selected) ? selected : available[0]);
	let panel = $state<HTMLDivElement>();
	let pending: Promise<unknown> | undefined;
	function fields(f: CareFacet) {
		return [ahvField(contact, f, text), ...insuranceFields(contact, f, text)].map((field) => {
			const key = field.key;
			if (key !== 'ahvNumber' && key !== 'insuranceNumber') return field;
			return {
				...field,
				copyValue: () => (current === f && visible(f) ? contact.aggregate.facets[f]?.[key] : undefined),
			};
		});
	}
	async function choose(next: CareFacet) {
		await pending;
		await tick();
		const invalid = panel?.querySelector<HTMLElement>('[data-editing] input, [data-editing] select');
		if (invalid) {
			invalid.focus();
			return;
		}
		if (visible(next)) selected = next;
	}
	function save(f: CareFacet, key: string, label: string, value: string) {
		if (mode(f) !== 'edit') return false;
		pending = savePatientField(workspace, contact, f, { key, label, value });
		return pending;
	}
</script>

{#if current}
	{@const facet = current}
	{@const title = workspace.t('ui.ws.contact_detail.insurance')}
	<ContactCard section={{ id: 'contact.insurance', title }}>
		{#snippet tools()}
			<Segments
				label={title}
				value={facet}
				options={available.map((value) => ({
					value,
					label: workspace.t(value === 'client' ? 'ui.ws.module.spitex' : 'ui.ws.module.physio'),
				}))}
				onchange={choose}
			/>
		{/snippet}
		<div bind:this={panel}>
			{#key contact.id + facet + mode(facet)}
				<div
					{@attach () => {
						workspace.recordAccess.opened(contact.id, facet);
					}}
				>
					<AttributeList
						list={{ fields: fields(facet), mode: mode(facet) }}
						onsave={(field, value) => save(facet, field.key, field.label, value)}
					/>
				</div>
			{/key}
		</div>
	</ContactCard>
{/if}
