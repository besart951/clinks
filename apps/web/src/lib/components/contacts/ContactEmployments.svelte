<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import type { PartyId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { PartyView } from '#lib/data/parties';
	import {
		addEmployment,
		employmentCandidates,
		employmentRows,
		removeEmployment,
	} from '#lib/features/contacts/contact-employments';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Where a person works, or who works for an organisation, and adding such a work relationship. */
	let {
		contact,
		parties,
		readonly = false,
	}: { contact: PartyView; parties: readonly PartyView[]; readonly?: boolean } = $props();
	const workspace = useWorkspace();
	const person = $derived(contact.party.kind === 'person');
	const rows = $derived(employmentRows(contact, parties));
	const candidates = $derived(employmentCandidates(contact, parties));
	let other = $state<PartyId | null>(null);
	let roleTitle = $state('');
	let missing = $state(false);

	async function add(event: SubmitEvent) {
		event.preventDefault();
		const chosen = candidates.find((candidate) => candidate.id === other);
		missing = !chosen;
		if (!chosen) return;
		if ((await addEmployment(workspace, contact, chosen, roleTitle)) !== null) {
			other = null;
			roleTitle = '';
		}
	}
</script>

{#if rows.length > 0}
	<ul class="divide-y">
		{#each rows as row (row.employment.id)}
			{@const name = row.other?.name ?? '…'}
			<li class="flex min-h-10 items-center gap-2 px-1 py-1.5 text-sm">
				<span class="min-w-0 flex-1">
					{#if row.other}
						<a class="font-medium hover:underline" href={href(`/contacts/${row.other.id}`)}>{name}</a>
					{:else}
						<span class="font-medium">{name}</span>
					{/if}
					{#if row.employment.roleTitle}<span class="text-muted-foreground"> · {row.employment.roleTitle}</span>{/if}
				</span>
				{#if !readonly}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={workspace.t('ui.ws.employment.remove', { name })}
						onclick={() => removeEmployment(workspace, row.employment)}
					>
						<X class="size-4" />
					</Button>
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-muted-foreground px-1 text-sm">{workspace.t('ui.ws.employment.empty')}</p>
{/if}

{#if !readonly}
	<form
		class="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto] sm:items-end"
		aria-label={workspace.t('ui.ws.employment.add_title')}
		onsubmit={add}
		novalidate
	>
		<FormField
			id="employment-party"
			label={workspace.t(person ? 'ui.ws.employment.organization' : 'ui.ws.employment.person')}
			error={missing ? workspace.t('error.ws.employment_party_required') : undefined}
		>
			<ContactPicker
				id="employment-party"
				bind:value={other}
				contacts={candidates}
				allowEmpty={false}
				invalid={missing}
				placeholder={workspace.t(person ? 'ui.ws.employment.choose_organization' : 'ui.ws.employment.choose_person')}
				onchange={() => (missing = false)}
			/>
		</FormField>
		<FormField id="employment-role" label={workspace.t('ui.ws.employment.role_title')}>
			<Input id="employment-role" bind:value={roleTitle} maxlength={120} autocomplete="organization-title" />
		</FormField>
		<Button type="submit" variant="outline">
			<Plus class="size-4" />{workspace.t('ui.ws.employment.add')}
		</Button>
	</form>
{/if}
