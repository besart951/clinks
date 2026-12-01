<script lang="ts">
	import ContactEntryForm from './ContactEntryForm.svelte';
	import { EntryEditor, type EntryFields } from '#lib/features/contacts/entry-editor.svelte';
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
	const uid = $props.id();
	const addId = `${uid}-add`;
	let showTitle = $state(false);
	const editor = new EntryEditor({
		blank: () => ({ other: null as PartyId | null, roleTitle: '' }),
		check: (draft): EntryFields =>
			candidates.some((party) => party.id === draft.other)
				? {}
				: { other: workspace.t('error.ws.employment_party_required') },
		save: async (draft) => {
			const chosen = candidates.find((party) => party.id === draft.other);
			return chosen ? addEmployment(workspace, contact, chosen, draft.roleTitle) : null;
		},
	});

	function start() {
		showTitle = false;
		editor.add();
	}
</script>

{#if rows.length > 0}
	<ul class="divide-y">
		{#each rows as row (row.employment.id)}
			{@const name = row.other?.name ?? '…'}
			<li class="flex min-h-10 items-center gap-2 px-1 py-1.5 text-sm">
				<span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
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
	{#if editor.target === 'new'}
		<div class="mt-2 px-1">
			<ContactEntryForm {editor} returnTo={addId} label={workspace.t('ui.ws.employment.add_title')}>
				<FormField
					id="{uid}-party"
					label={workspace.t(person ? 'ui.ws.employment.organization' : 'ui.ws.employment.person')}
					error={editor.fields.other}
				>
					<ContactPicker
						id="{uid}-party"
						bind:value={editor.draft.other}
						contacts={candidates}
						allowEmpty={false}
						invalid={!!editor.fields.other}
						onchange={() => editor.clear('other')}
						placeholder={workspace.t(
							person ? 'ui.ws.employment.choose_organization' : 'ui.ws.employment.choose_person',
						)}
					/>
				</FormField>
				{#if showTitle}
					<FormField id="{uid}-role" label={workspace.t('ui.ws.employment.role_title')}>
						<Input
							id="{uid}-role"
							bind:value={editor.draft.roleTitle}
							maxlength={120}
							autocomplete="organization-title"
							{@attach (input) => {
								input.focus();
							}}
						/>
					</FormField>
				{:else}
					<Button
						type="button"
						variant="outline"
						size="sm"
						class="justify-self-start"
						onclick={() => (showTitle = true)}
					>
						<Plus class="size-4" />{workspace.t('ui.ws.employment.add_role_title')}
					</Button>
				{/if}
			</ContactEntryForm>
		</div>
	{:else}
		<Button id={addId} class="mt-2" size="sm" variant="outline" onclick={start}>
			<Plus class="size-4" />{workspace.t('ui.ws.employment.add_title')}
		</Button>
	{/if}
{/if}
