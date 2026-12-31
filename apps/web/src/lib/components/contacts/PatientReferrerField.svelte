<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import AddressFields from '#lib/components/common/AddressFields.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { normalizeZsr } from '@clinks/domain/formats';
	import { createOptionSearch } from '#lib/components/common/option-search';
	import { Resource } from '#lib/state/resource.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { partyTableNames } from '#lib/data/parties/directory';
	import { canSeeRole, canSetRole, partiesWithRole } from '#lib/features/contacts/contact-roles';
	import { emptyReferrer, type ReferrerDraft } from '#lib/data/parties/referrer-selection';
	import type { ContactFormModel } from '#lib/features/contacts/contact-form.svelte';

	let { form }: { form: ContactFormModel } = $props();
	const workspace = useWorkspace();
	const canRead = canSeeRole(workspace, 'referrer');
	const canAdd = canSetRole(workspace, 'referrer');
	const directory = new Resource(workspace.changes, partyTableNames, () => partiesWithRole(workspace, 'referrer'));
	onMount(() => (canRead ? directory.connect() : undefined));
	let query = $state('');
	const options = $derived(
		(directory.data ?? []).map((view) => {
			const facet = view.aggregate.facets.referrer;
			const address = view.contactable.address;
			return {
				value: view.id,
				label: view.name,
				detail: [facet?.institution, address?.city].filter(Boolean).join(' · '),
				keywords: [facet?.glnNumber, facet?.zsrNumber, facet?.specialty, address?.zip].filter(Boolean).join(' '),
			};
		}),
	);
	const search = $derived(createOptionSearch(options));
	const searchQuery = $derived(/^[a-z]\s*[\d.\s]+$/iu.test(query.trim()) ? normalizeZsr(query) : query);
	const matches = $derived(query.trim().length >= 2 ? search(searchQuery).slice(0, 8) : []);
	const selected = $derived(
		form.referrer.mode === 'existing'
			? options.find((item) => item.value === (form.referrer.mode === 'existing' ? form.referrer.id : ''))
			: null,
	);
	const fields = [
		{ key: 'firstName', label: 'ui.ws.field.first_name' },
		{ key: 'lastName', label: 'ui.ws.field.last_name' },
		{ key: 'institution', label: 'ui.ws.facet.institution' },
		{ key: 'glnNumber', label: 'ui.ws.facet.gln_number' },
		{ key: 'zsrNumber', label: 'ui.ws.facet.zsr_number' },
		{ key: 'phone', label: 'ui.ws.field.phone' },
	] as const satisfies readonly { key: keyof ReferrerDraft; label: string }[];

	function choose(id: string) {
		const item = options.find((option) => option.value === id);
		if (!item) return;
		form.referrer = { mode: 'existing', id: item.value };
		query = '';
	}
	function reset() {
		form.referrer = { mode: 'none' };
		query = '';
	}
</script>

{#if canRead}
	<fieldset class="space-y-2 rounded-lg border p-3">
		<legend class="px-1 text-sm font-medium">{workspace.t('ui.ws.contact_role.referrer')}</legend>
		{#if form.referrer.mode === 'new'}
			<Tabs.Root
				value={form.referrer.draft.kind}
				onValueChange={(kind) => {
					if (form.referrer.mode === 'new' && (kind === 'person' || kind === 'organization'))
						form.referrer.draft.kind = kind;
				}}
			>
				<Tabs.List class="mobile-segments w-full">
					<Tabs.Trigger value="person">{workspace.t('ui.ws.contacts.kind_person')}</Tabs.Trigger>
					<Tabs.Trigger value="organization">{workspace.t('ui.ws.contacts.kind_company')}</Tabs.Trigger>
				</Tabs.List>
			</Tabs.Root>
			<div class="grid gap-3 sm:grid-cols-2">
				{#each fields.filter((field) => form.referrer.mode === 'new' && (form.referrer.draft.kind === 'person' || (field.key !== 'firstName' && field.key !== 'lastName'))) as field (field.key)}
					<FormField
						id={'ref-' + field.key}
						label={workspace.t(field.label)}
						feedback={{ error: form.fields['referrer.' + field.key] }}
					>
						<Input
							id={'ref-' + field.key}
							bind:value={form.referrer.draft[field.key]}
							aria-invalid={!!form.fields['referrer.' + field.key]}
							autocomplete="off"
						/>
					</FormField>
				{/each}
			</div>
			{#if form.referrer.draft.kind === 'organization'}
				<FormField
					id="ref-organization"
					label={workspace.t('ui.ws.field.company')}
					feedback={{ error: form.fields['referrer.organizationName'] }}
				>
					<Input id="ref-organization" bind:value={form.referrer.draft.organizationName} />
				</FormField>
			{/if}
			<AddressFields
				id="ref-address"
				bind:address={form.referrer.draft.address}
				errors={{ zip: form.fields['referrer.address.zip'] }}
			/>
			<Button type="button" variant="outline" size="sm" onclick={reset}>{workspace.t('ui.ws.cancel')}</Button>
		{:else if form.referrer.mode === 'existing'}
			<div class="flex flex-wrap items-center justify-between gap-2">
				<span class="text-sm">{selected?.label ?? '…'}</span>
				<Button type="button" variant="outline" size="sm" onclick={reset}>
					{workspace.t('ui.ws.inline.remove', { field: workspace.t('ui.ws.contact_role.referrer') })}
				</Button>
			</div>
		{:else}
			<FormField id="referrer-search" label={workspace.t('ui.ws.referrer.search')}>
				<Input id="referrer-search" bind:value={query} autocomplete="off" />
			</FormField>
			{#if query.trim().length >= 2}
				<div aria-live="polite">
					{#if directory.status === 'loading'}
						<p class="text-muted-foreground text-sm">{workspace.t('ui.loading')}</p>
					{:else if directory.status === 'error' || directory.status === 'forbidden'}
						<p class="text-destructive text-sm">{directory.error || workspace.t('error.internal')}</p>
					{:else if matches.length === 0}
						<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.command.empty')}</p>
					{:else}
						<ul class="divide-y rounded-md border">
							{#each matches as item (item.value)}
								<li>
									<button
										type="button"
										class="hover:bg-muted focus-visible:ring-ring flex w-full flex-wrap gap-x-2 px-3 py-2 text-left text-sm focus-visible:ring-2"
										onclick={() => choose(item.value)}
									>
										<span>{item.label}</span><span class="text-muted-foreground">{item.detail}</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{:else}
				<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.referrer.local')}</p>
			{/if}
			{#if canAdd}
				<Button
					type="button"
					variant="outline"
					size="sm"
					onclick={() => (form.referrer = { mode: 'new', draft: emptyReferrer() })}
				>
					{workspace.t('ui.ws.referrer.new')}
				</Button>
			{/if}
		{/if}
	</fieldset>
{/if}
