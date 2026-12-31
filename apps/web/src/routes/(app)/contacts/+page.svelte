<script lang="ts">
	import LabelChip from '#lib/components/contacts/LabelChip.svelte';
	import { namedLabels } from '#lib/features/contacts/contact-labels';
	import { contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Plus from '@lucide/svelte/icons/plus';
	import Upload from '@lucide/svelte/icons/upload';
	import Archive from '@lucide/svelte/icons/archive';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Merge from '@lucide/svelte/icons/merge';
	import Users from '@lucide/svelte/icons/users';
	import Building2 from '@lucide/svelte/icons/building-2';
	import * as Table from '@clinks/ui/components/ui/table';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Label } from '@clinks/ui/components/ui/label';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import FilterBar from '#lib/components/common/FilterBar.svelte';
	import FilterField from '#lib/components/common/FilterField.svelte';
	import SortHeader from '#lib/components/common/SortHeader.svelte';
	import LabelChecklist from '#lib/components/contacts/LabelChecklist.svelte';
	import { hasLabels } from '#lib/features/contacts/contact-labels';
	import Choice from '#lib/components/common/Choice.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import ContactFormSheet from '#lib/components/contacts/ContactFormSheet.svelte';
	import ImportContactsDialog from '#lib/components/contacts/ImportContactsDialog.svelte';
	import MergeContactsDialog from '#lib/components/contacts/MergeContactsDialog.svelte';
	import { ContactsModel } from '#lib/features/contacts/contacts.svelte';
	import Initials from '@clinks/ui/kit/Initials.svelte';
	import { ContactMergeModel } from '#lib/features/contacts/contact-merge.svelte';
	import type { PartyView } from '#lib/data/parties/directory';
	import { href, navigate, routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();

	// Keep the 44px hit area centred inside the selection column, separate from opening the contact.
	const selectionTarget = 'touch-check max-md:ms-1';
	const model = new ContactsModel(workspace);
	const canWrite = $derived(workspace.session.can('contacts.write'));
	let sheet: ContactFormSheet;
	let mergeDialog: MergeContactsDialog;
	let importOpen = $state(false);
	let confirm = $state<ConfirmRequest | null>(null);
	const selectedContacts = $derived(
		(model.resource.data ?? []).filter((contact) => model.selected.includes(contact.id)),
	);

	onMount(() => {
		const stop = model.connect();
		const stopShortcut = workspace.shortcuts.registerNewAction(() => canWrite && sheet.show(null));
		const query = routeQuery(page.url);
		model.filterRole(query.get('role'));
		// From a mail's sender card: the address and name are filled in.
		if (query.get('new') === '1' && canWrite) {
			const [firstName = '', ...rest] = (query.get('name') ?? '').trim().split(/\s+/);
			sheet.show(null, { email: query.get('email') ?? '', firstName, lastName: rest.join(' ') });
		}
		return () => {
			stop();
			stopShortcut();
		};
	});

	function openMerge(contacts: PartyView[]) {
		mergeDialog.show(contacts);
	}

	function askDelete() {
		const contacts = selectedContacts;
		confirm = {
			title:
				contacts.length === 1
					? workspace.t('ui.ws.contacts.delete_one', { name: contacts[0].name })
					: workspace.t('ui.ws.contacts.delete_title', { count: contacts.length }),
			description: workspace.t('ui.ws.contacts.delete_text'),
			confirmLabel: workspace.t('ui.ws.delete'),
			destructive: true,
			onConfirm: () => model.remove(contacts),
		};
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.module.contacts')} · CLinks</title></svelte:head>

<ModuleGate permission="contacts.read">
	<PageHeader title={workspace.t('ui.ws.module.contacts')} about={workspace.t('ui.ws.contacts.description')}>
		{#snippet actions()}
			{#if canWrite}
				<Button
					variant="outline"
					aria-label={workspace.t('ui.ws.contacts.import')}
					title={workspace.t('ui.ws.contacts.import')}
					onclick={() => (importOpen = true)}
				>
					<Upload class="size-4" /><span class="max-sm:hidden">{workspace.t('ui.ws.contacts.import')}</span>
				</Button>
				<Button onclick={() => sheet.show(null)} aria-keyshortcuts="N">
					<Plus class="size-4" />{workspace.t('ui.ws.command.new_contact')}
				</Button>
			{/if}
		{/snippet}
	</PageHeader>

	<FilterBar
		bind:search={model.search}
		searchLabel={workspace.t('ui.ws.contacts.search')}
		reset={{ active: model.activeFilters, onreset: () => model.resetFilters() }}
	>
		{#snippet filters()}
			<FilterField label={workspace.t('ui.ws.contacts.kind')}>
				<Choice
					bind:value={model.kind}
					field={{ label: workspace.t('ui.ws.contacts.kind') }}
					options={[
						{ value: 'all', label: workspace.t('ui.ws.contacts.kind_all') },
						{ value: 'person', label: workspace.t('ui.ws.contacts.kind_person') },
						{ value: 'organization', label: workspace.t('ui.ws.contacts.kind_company') },
					]}
				/>
			</FilterField>
			{#if model.roleOptions.length > 0}
				<FilterField label={workspace.t('ui.ws.contact_role.title')}>
					<Choice
						value={model.role}
						onchange={(value) => model.filterRole(value)}
						field={{
							label: workspace.t('ui.ws.contact_role.title'),
							placeholder: workspace.t('ui.ws.contact_role.filter_all'),
						}}
						options={[
							{ value: '', label: workspace.t('ui.ws.contact_role.filter_all') },
							...model.roleOptions.map((role) => ({ value: role, label: workspace.t(contactRoleLabels[role]) })),
						]}
					/>
				</FilterField>
			{/if}
			{#if model.catalog.data && hasLabels(model.catalog.data)}
				<FilterField label={workspace.t('ui.ws.labels.title')}>
					<LabelChecklist catalog={model.catalog.data} bind:value={model.labels} />
				</FilterField>
			{/if}
			<FilterField label={workspace.t('ui.ws.sort')}>
				<Choice
					bind:value={model.sort}
					field={{ label: workspace.t('ui.ws.sort') }}
					options={[
						{ value: 'name', label: workspace.t('ui.ws.contacts.sort_name') },
						{ value: 'city', label: workspace.t('ui.ws.contacts.sort_city') },
						{ value: 'created', label: workspace.t('ui.ws.contacts.sort_created') },
					]}
				/>
			</FilterField>
			<div class="flex items-center justify-between gap-3">
				<Label for="show-archived">{workspace.t('ui.ws.contacts.show_archived')}</Label>
				<Switch id="show-archived" bind:checked={model.showArchived} />
			</div>
		{/snippet}
		{#if model.duplicates.length > 0 && canWrite}
			<Button
				variant="ghost"
				size="sm"
				class="ml-auto text-amber-700 dark:text-amber-400"
				onclick={() => openMerge(model.duplicates[0])}
			>
				<Merge class="size-4" />{workspace.t('ui.ws.contacts.duplicates', { count: model.duplicates.length })}
			</Button>
		{/if}
	</FilterBar>

	{#if model.selected.length > 0 && canWrite}
		<div
			class="bg-muted mb-3 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm"
			role="region"
			aria-label={workspace.t('ui.ws.selection')}
		>
			<span class="font-medium">{workspace.t('ui.ws.selected', { count: model.selected.length })}</span>
			<div class="flex-1"></div>
			{#if ContactMergeModel.mergeable(selectedContacts)}
				<Button size="sm" variant="outline" onclick={() => openMerge(selectedContacts)}>
					<Merge class="size-4" />{workspace.t('ui.ws.contacts.merge_submit')}
				</Button>
			{/if}
			<Button size="sm" variant="outline" onclick={() => model.archive(selectedContacts, !model.showArchived)}>
				<Archive class="size-4" />{model.showArchived
					? workspace.t('ui.ws.contacts.unarchive')
					: workspace.t('ui.ws.contacts.archive')}
			</Button>
			<Button size="sm" variant="destructive" onclick={askDelete}>
				<Trash2 class="size-4" />{workspace.t('ui.ws.delete')}
			</Button>
		</div>
	{/if}

	<AsyncView resource={model.resource} isEmpty={() => model.visible.length === 0}>
		{#snippet empty()}
			<EmptyState
				icon={Users}
				title={workspace.t('ui.ws.contacts.empty_title')}
				description={workspace.t('ui.ws.contacts.empty_text')}
			>
				{#snippet action()}
					{#if canWrite && !model.search}<Button onclick={() => sheet.show(null)}>
							<Plus class="size-4" />{workspace.t('ui.ws.command.new_contact')}
						</Button>{/if}
				{/snippet}
			</EmptyState>
		{/snippet}
		<div class="bg-card mobile-panel rounded-[var(--detail-radius)] border">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						{#if canWrite}
							<Table.Head class="w-10 max-md:w-11 max-md:h-11">
								<Checkbox
									class={selectionTarget}
									checked={model.visible.length > 0 &&
										model.visible.every((contact) => model.selected.includes(contact.id))}
									onCheckedChange={() => model.toggleAll()}
									aria-label={workspace.t('ui.ws.select_all')}
								/>
							</Table.Head>
						{/if}
						<Table.Head aria-sort={model.sort === 'name' ? 'ascending' : undefined}>
							<SortHeader
								label={workspace.t('ui.ws.contacts.name')}
								active={model.sort === 'name'}
								onsort={() => (model.sort = 'name')}
							/>
						</Table.Head>
						<Table.Head class="hidden md:table-cell">{workspace.t('ui.email')}</Table.Head>
						<Table.Head class="hidden lg:table-cell">{workspace.t('ui.ws.field.phone')}</Table.Head>
						<Table.Head class="hidden sm:table-cell" aria-sort={model.sort === 'city' ? 'ascending' : undefined}>
							<SortHeader
								label={workspace.t('ui.ws.field.city')}
								active={model.sort === 'city'}
								onsort={() => (model.sort = 'city')}
							/>
						</Table.Head>
						<Table.Head class="hidden xl:table-cell">{workspace.t('ui.ws.labels.title')}</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each model.visible as contact (contact.id)}
						{@const detail =
							contact.contactable.phone ||
							contact.contactable.mobile ||
							contact.contactable.email ||
							contact.contactable.address?.city}
						<Table.Row class="cursor-pointer max-md:[&_td]:py-3" onclick={() => navigate(`/contacts/${contact.id}`)}>
							{#if canWrite}
								<Table.Cell onclick={(event: MouseEvent) => event.stopPropagation()}>
									<Checkbox
										class={selectionTarget}
										checked={model.selected.includes(contact.id)}
										onCheckedChange={() => model.toggle(contact.id)}
										aria-label={workspace.t('ui.ws.select', { name: contact.name })}
									/>
								</Table.Cell>
							{/if}
							<Table.Cell>
								<a
									href={href(`/contacts/${contact.id}`)}
									aria-label={contact.name}
									aria-describedby={detail ? 'contact-detail-' + contact.id : undefined}
									class="flex items-center gap-2.5 font-medium max-md:gap-3 max-md:text-base max-md:[&_.pav]:size-11 max-[22rem]:gap-2 max-[22rem]:[&_.pav]:size-9 max-md:[&_.pav]:rounded-2xl max-md:[&_.pav]:text-sm"
									onclick={(event) => event.stopPropagation()}
								>
									{#if contact.party.kind === 'organization'}<span
											class="bg-muted text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md max-md:size-11 max-[22rem]:size-9 max-md:rounded-2xl"
										>
											<Building2 class="size-3.5" />
										</span>{:else}<Initials name={contact.name} />{/if}
									<span class="grid min-w-0 whitespace-normal [overflow-wrap:anywhere]">
										{contact.name}
										{#if detail}<span
												id={'contact-detail-' + contact.id}
												class="text-muted-foreground mt-0.5 text-[13px] font-normal tabular-nums sm:hidden"
											>
												{detail}
											</span>{/if}
									</span>
								</a>
							</Table.Cell>
							<Table.Cell class="text-muted-foreground hidden max-w-64 whitespace-normal wrap-anywhere md:table-cell">
								{contact.contactable.email ?? ''}
							</Table.Cell>
							<Table.Cell class="text-foreground/80 hidden tabular-nums lg:table-cell">
								{contact.contactable.phone ?? contact.contactable.mobile ?? ''}
							</Table.Cell>
							<Table.Cell class="hidden sm:table-cell">{contact.contactable.address?.city ?? ''}</Table.Cell>
							<Table.Cell class="hidden xl:table-cell">
								<div class="flex flex-wrap gap-1">
									{#if model.catalog.data}
										{#each namedLabels(model.catalog.data, contact.party.labels) as label (label.id)}<LabelChip
												{label}
											/>{/each}
									{/if}
								</div>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
		<p class="text-muted-foreground mt-2 text-xs">
			{workspace.t('ui.ws.contacts.count', { count: model.visible.length })}
		</p>
	</AsyncView>
</ModuleGate>

<ContactFormSheet bind:this={sheet} onSaved={(contact) => navigate(`/contacts/${contact.id}`)} />
<ImportContactsDialog
	bind:open={importOpen}
	catalog={model.catalog.data}
	onImport={(drafts, asReferrers) => model.importContacts(drafts, asReferrers)}
/>
<MergeContactsDialog bind:this={mergeDialog} onMerge={(kept, others, decided) => model.merge(kept, others, decided)} />
<ConfirmDialog bind:request={confirm} />
