<script lang="ts">
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import PanelLeft from '@lucide/svelte/icons/panel-left';
	import type { Role } from '@clinks/domain/tenancy';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import RoleList from '#lib/components/settings/roles/RoleList.svelte';
	import RoleDetail from '#lib/components/settings/roles/RoleDetail.svelte';
	import RoleMatrix from '#lib/components/settings/roles/RoleMatrix.svelte';
	import { RolesModel, type RolesView } from '#lib/features/settings/roles.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new RolesModel(workspace);
	let confirm = $state<ConfirmRequest | null>(null);
	onMount(() => model.resource.connect());

	const views = [
		{ value: 'detail', icon: PanelLeft, label: 'ui.ws.roles.view_detail' },
		{ value: 'matrix', icon: Columns3, label: 'ui.ws.roles.view_matrix' },
	] as const satisfies readonly { value: RolesView; label: string; icon: unknown }[];

	/** Leaving unsaved changes asks first. */
	function guarded(then: () => void) {
		if (!model.editor.dirty) return then();
		confirm = {
			title: workspace.t('ui.ws.unsaved.title'),
			description: workspace.t('ui.ws.unsaved.text'),
			confirmLabel: workspace.t('ui.ws.unsaved.discard'),
			destructive: true,
			onConfirm: then,
		};
	}

	function open(role: Role) {
		guarded(() => {
			model.editor.select(role);
			model.view = 'detail';
		});
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.roles')} · CLinks</title></svelte:head>

<ModuleGate permission="roles.manage">
	<PageHeader title={workspace.t('ui.ws.settings.roles')} about={workspace.t('ui.ws.roles.text')}>
		{#snippet actions()}
			<div
				class="bg-muted hidden rounded-lg p-0.5 md:inline-flex"
				role="group"
				aria-label={workspace.t('ui.ws.view.label')}
			>
				{#each views as option (option.value)}
					<Button
						variant="ghost"
						size="sm"
						class="aria-pressed:bg-background aria-pressed:shadow-xs"
						aria-pressed={model.view === option.value}
						onclick={() => (model.view = option.value)}
					>
						<option.icon class="size-4" />{workspace.t(option.label)}
					</Button>
				{/each}
			</div>
			<Button
				onclick={() =>
					guarded(() => {
						model.editor.edit(null);
						model.view = 'detail';
						model.editor.tab = 'rights';
					})}
			>
				<Plus class="size-4" />{workspace.t('ui.ws.roles.new')}
			</Button>
		{/snippet}
	</PageHeader>
	<AsyncView resource={model.resource}>
		{#snippet children(data)}
			{@const available = model.available(data.roles)}
			{@const selected = model.editor.editing?.id === null ? null : model.selected(data.roles)}
			{#if model.view === 'matrix'}
				<div class="max-md:hidden"><RoleMatrix {model} roles={available} onopen={open} /></div>
			{/if}
			<div class="@container">
				<div class="grid gap-3 @2xl:grid-cols-[15rem_minmax(0,1fr)] {model.view === 'matrix' ? 'md:hidden' : ''}">
					<!-- Wide screens: the roles in a list beside; narrower ones: a choice above the role. -->
					<aside class="hidden @2xl:block"><RoleList {model} roles={data.roles} {selected} onselect={open} /></aside>
					{#if selected}<div class="@2xl:hidden">
							<Choice
								field={{ searchable: true, label: workspace.t('ui.ws.roles.choose') }}
								value={selected?.id ?? ''}
								options={available.map((role) => ({ value: role.id, label: role.name }))}
								onchange={(id) => {
									const role = available.find((candidate) => candidate.id === id);
									if (role) open(role);
								}}
							/>
						</div>
					{/if}<RoleDetail {model} role={selected} roles={data.roles} />
				</div>
			</div>
		{/snippet}
	</AsyncView>
</ModuleGate>
<ConfirmDialog bind:request={confirm} />
