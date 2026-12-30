<script lang="ts">
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Tags from '@lucide/svelte/icons/tags';
	import type { PartyRole } from '@clinks/domain/party-roles';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Label } from '@clinks/ui/components/ui/label';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import LabelGroupCard from '#lib/components/settings/labels/LabelGroupCard.svelte';
	import { contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import { LabelSettingsModel } from '#lib/features/settings/labels.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new LabelSettingsModel(workspace);
	onMount(() => model.connect());

	let name = $state('');
	let kind = $state<'single' | 'multiple'>('single');
	let role = $state<PartyRole | ''>('');
	let creating = $state(false);
	let search = $state('');
	const query = $derived(search.trim().toLowerCase());
	// Show the entire group for a match. Removing individual rows would change the order used by the grip.
	const matches = $derived(
		model.groups.filter(
			(group) =>
				group.name.toLowerCase().includes(query) ||
				group.options.some(
					(option) => (model.showArchived || !option.archived) && option.name.toLowerCase().includes(query),
				),
		),
	);

	async function addGroup(event: SubmitEvent) {
		event.preventDefault();
		if (!name.trim()) return;
		if ((await model.addGroup(name, kind === 'multiple', role || null)) !== null) {
			name = '';
			role = '';
			creating = false;
		}
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.labels')} · CLinks</title></svelte:head>

<ModuleGate permission="contacts.labels.manage">
	<PageHeader title={workspace.t('ui.ws.settings.labels')} about={workspace.t('ui.ws.labels.settings_text')}>
		{#snippet actions()}<Button onclick={() => (creating = true)}>
				<Plus class="size-4" />{workspace.t('ui.ws.labels.new_group')}
			</Button>{/snippet}
	</PageHeader>

	<AsyncView resource={model.catalog} isEmpty={() => (model.catalog.data?.groups.length ?? 0) === 0}>
		{#snippet empty()}
			<EmptyState
				icon={Tags}
				title={workspace.t('ui.ws.labels.empty_title')}
				description={model.suggestions.length > 0
					? workspace.t('ui.ws.labels.empty_suggest', {
							groups: model.suggestions.map((suggestion) => suggestion.name).join(', '),
						})
					: workspace.t('ui.ws.labels.empty_text')}
			>
				{#snippet action()}
					{#if model.suggestions.length > 0}
						<Button onclick={() => model.takeSuggestions()}>
							<Sparkles class="size-4" />{workspace.t('ui.ws.labels.take_suggestions')}
						</Button>
					{/if}
				{/snippet}
			</EmptyState>
		{/snippet}
		<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
			<SearchInput bind:value={search} label={workspace.t('ui.ws.labels.search')} class="w-full sm:w-72" />
			<div class="touch-target ms-auto flex items-center gap-3 pe-1 max-md:pe-3">
				<Label class="max-md:min-h-11" for="labels-archived">{workspace.t('ui.ws.labels.show_archived')}</Label>
				<Switch id="labels-archived" bind:checked={model.showArchived} />
			</div>
		</div>
		<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] items-start gap-3">
			{#each matches as group (group.id)}
				<LabelGroupCard {model} {group} groups={model.groups} />
			{:else}<p class="text-muted-foreground col-span-full py-4 text-sm" role="status">
					{workspace.t('ui.ws.command.empty')}
				</p>
			{/each}
		</div>
	</AsyncView>

	<Dialog.Root bind:open={creating}>
		<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
			<form class="grid gap-4" onsubmit={addGroup}>
				<Dialog.Header><Dialog.Title>{workspace.t('ui.ws.labels.new_group')}</Dialog.Title></Dialog.Header>
				<FormField id="new-group-name" label={workspace.t('ui.ws.labels.group_name')}>
					<Input id="new-group-name" bind:value={name} placeholder={workspace.t('ui.ws.labels.group_placeholder')} />
				</FormField>
				<div class="grid gap-4 sm:grid-cols-2">
					<FormField id="new-group-kind" label={workspace.t('ui.ws.labels.kind')}>
						<Choice
							field={{ id: 'new-group-kind', label: workspace.t('ui.ws.labels.kind') }}
							bind:value={kind}
							options={[
								{ value: 'single', label: workspace.t('ui.ws.labels.kind_single') },
								{ value: 'multiple', label: workspace.t('ui.ws.labels.kind_multiple') },
							]}
						/>
					</FormField>
					<FormField id="new-group-role" label={workspace.t('ui.ws.labels.role')}>
						<Choice
							field={{ id: 'new-group-role', label: workspace.t('ui.ws.labels.role') }}
							bind:value={role}
							options={[
								{ value: '', label: workspace.t('ui.ws.labels.role_all') },
								...model.roleOptions.map((option) => ({
									value: option,
									label: workspace.t(contactRoleLabels[option]),
								})),
							]}
						/>
					</FormField>
				</div>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (creating = false)}>
						{workspace.t('ui.ws.cancel')}
					</Button>
					<Button type="submit" disabled={!name.trim()}>{workspace.t('ui.ws.labels.add_group')}</Button>
				</Dialog.Footer>
			</form>
		</Dialog.Content>
	</Dialog.Root>
</ModuleGate>
