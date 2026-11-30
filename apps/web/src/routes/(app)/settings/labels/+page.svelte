<script lang="ts">
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Tags from '@lucide/svelte/icons/tags';
	import type { ContactRole } from '@clinks/domain/contact-roles';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Label } from '@clinks/ui/components/ui/label';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import LabelGroupCard from '#lib/components/settings/labels/LabelGroupCard.svelte';
	import { contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import { LabelSettingsModel } from '#lib/features/settings/labels.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new LabelSettingsModel(workspace);
	onMount(() => model.connect());

	let name = $state('');
	let kind = $state<'single' | 'multiple'>('single');
	let role = $state<ContactRole | ''>('');

	async function addGroup(event: SubmitEvent) {
		event.preventDefault();
		if (!name.trim()) return;
		if ((await model.addGroup(name, kind === 'multiple', role || null)) !== null) {
			name = '';
			role = '';
		}
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.labels')} · CLinks</title></svelte:head>

<ModuleGate permission="contacts.labels.manage">
	<PageHeader title={workspace.t('ui.ws.settings.labels')} description={workspace.t('ui.ws.labels.settings_text')} />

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
		<div class="mb-4 flex items-center justify-end gap-2">
			<Switch id="labels-archived" bind:checked={model.showArchived} />
			<Label for="labels-archived">{workspace.t('ui.ws.labels.show_archived')}</Label>
		</div>
		<div class="grid items-start gap-4 xl:grid-cols-2">
			{#each model.groups as group (group.id)}
				<LabelGroupCard {model} {group} groups={model.groups} />
			{/each}
		</div>
	</AsyncView>

	<form
		class="bg-card mt-6 grid gap-3 rounded-xl border p-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end"
		aria-labelledby="new-group-title"
		onsubmit={addGroup}
	>
		<h2 id="new-group-title" class="font-medium sm:col-span-4">{workspace.t('ui.ws.labels.new_group')}</h2>
		<FormField id="new-group-name" label={workspace.t('ui.ws.labels.group_name')}>
			<Input id="new-group-name" bind:value={name} placeholder={workspace.t('ui.ws.labels.group_placeholder')} />
		</FormField>
		<FormField id="new-group-kind" label={workspace.t('ui.ws.labels.kind')}>
			<Choice
				id="new-group-kind"
				bind:value={kind}
				class="w-44"
				label={workspace.t('ui.ws.labels.kind')}
				options={[
					{ value: 'single', label: workspace.t('ui.ws.labels.kind_single') },
					{ value: 'multiple', label: workspace.t('ui.ws.labels.kind_multiple') },
				]}
			/>
		</FormField>
		<FormField id="new-group-role" label={workspace.t('ui.ws.labels.role')}>
			<Choice
				id="new-group-role"
				bind:value={role}
				class="w-44"
				label={workspace.t('ui.ws.labels.role')}
				options={[
					{ value: '', label: workspace.t('ui.ws.labels.role_all') },
					...model.roleOptions.map((option) => ({ value: option, label: workspace.t(contactRoleLabels[option]) })),
				]}
			/>
		</FormField>
		<Button type="submit" disabled={!name.trim()}>
			<Plus class="size-4" />{workspace.t('ui.ws.labels.add_group')}
		</Button>
	</form>
</ModuleGate>
