<script lang="ts">
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import Copy from '@lucide/svelte/icons/copy';
	import Lock from '@lucide/svelte/icons/lock';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import type { Role } from '@clinks/domain/tenancy';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import FormField from '#lib/components/common/FormField.svelte';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import RoleRights from './RoleRights.svelte';
	import RoleMembers from './RoleMembers.svelte';
	import type { RolesModel } from '#lib/features/settings/roles.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** One role: name, kind and what it is for, then its rights or its members; changes are saved together. */
	let { model, role, roles }: { model: RolesModel; role: Role | null; roles: Role[] } = $props();
	const workspace = useWorkspace();
	let confirm = $state<ConfirmRequest | null>(null);
	/** A new role or a copy, not saved yet. */
	const draft = $derived(model.editor.editing?.id === null);
	const shown = $derived(draft ? null : role);
	const section = $derived(shown ? model.section(shown) : 'custom');
	const product = $derived(shown ? model.templateProduct(shown) : null);
	const dormant = $derived(shown ? model.dormant(shown) : []);
	const about = $derived(
		!shown
			? workspace.t('ui.ws.roles.about_new')
			: shown.kind !== 'custom'
				? workspace.t(`ui.ws.roles.about_${shown.kind}`)
				: shown.template
					? workspace.t(`ui.ws.roles.about_${shown.template.replace('.', '_')}`)
					: workspace.t('ui.ws.roles.about_custom'),
	);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		await model.editor.save();
	}

	function askDelete(target: Role) {
		confirm = {
			title: workspace.t('ui.ws.roles.delete_title', { name: target.name }),
			description: workspace.t('ui.ws.roles.delete_text'),
			confirmLabel: workspace.t('ui.ws.delete'),
			destructive: true,
			onConfirm: () => model.editor.remove(target),
		};
	}
</script>

<form id="role-form" class="min-w-0 space-y-2 lg:space-y-4" onsubmit={save} novalidate>
	<header class="space-y-2">
		<div class="flex flex-wrap items-end gap-3">
			<div class="min-w-0 flex-[1_1_11rem]">
				{#if !shown || model.editor.editable(shown)}
					<FormField
						id="role-name"
						label={workspace.t('ui.ws.roles.name')}
						feedback={{ error: model.editor.fields.name }}
					>
						<Input
							id="role-name"
							class="max-w-sm text-base font-semibold"
							value={model.editor.nameOf(shown)}
							oninput={(event) => model.editor.rename(shown, event.currentTarget.value)}
							aria-invalid={!!model.editor.fields.name}
						/>
					</FormField>
				{:else}
					<h2 class="flex items-center gap-2 text-lg font-semibold">
						<span class="min-w-0 wrap-anywhere">{shown.name}</span>{#if shown.kind !== 'custom'}<Toggletip
								label={workspace.t('ui.ws.roles.protected')}
							>
								{#snippet trigger()}<span class="grid place-items-center max-md:size-11">
										<Lock class="text-muted-foreground size-4" aria-hidden="true" />
									</span>{/snippet}
								{workspace.t('ui.ws.roles.read_only')}
							</Toggletip>{/if}
					</h2>
				{/if}
			</div>
			{#if shown}
				<div class="flex flex-wrap gap-2 max-md:[&>button]:min-h-11 max-md:[&>button]:min-w-11">
					<Button
						variant="outline"
						size="sm"
						onclick={() => model.editor.duplicate(shown, workspace.t('ui.ws.roles.copy_name', { name: shown.name }))}
					>
						<Copy class="size-4" />{workspace.t('ui.ws.roles.duplicate')}
					</Button>
					{#if shown.template}<Button variant="outline" size="sm" onclick={() => model.editor.reset(shown)}>
							<RotateCcw class="size-4" />{workspace.t('ui.ws.roles.reset')}
						</Button>{/if}
					{#if model.editor.editable(shown)}<Button
							variant="ghost"
							size="sm"
							class="text-destructive"
							aria-label={workspace.t('ui.ws.roles.delete_title', { name: shown.name })}
							title={workspace.t('ui.ws.delete')}
							onclick={() => askDelete(shown)}
						>
							<Trash2 class="size-4" />
						</Button>{/if}
				</div>
			{/if}
		</div>
		<p class="flex flex-wrap items-center gap-2 text-sm">
			<span
				class="rounded border px-1.5 py-0.5 text-[11px] font-medium {section === 'template'
					? 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200'
					: section === 'system'
						? 'bg-muted'
						: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'}"
			>
				{product
					? workspace.t('ui.ws.roles.template', { product: workspace.t(`ui.ws.roles.group_${product}`) })
					: workspace.t(`ui.ws.roles.kind_${section}`)}
			</span>
			{#if shown && !model.editor.editable(shown)}<span class="text-muted-foreground text-xs font-medium">
					{workspace.t('ui.ws.access.view_only')}
				</span>{/if}
			<span class="text-muted-foreground hidden lg:inline">{about}</span>
			<span class="lg:hidden max-md:[&>.toggletip]:size-11">
				<Toggletip label={workspace.t('ui.ws.roles.about_label')}>{about}</Toggletip>
			</span>
		</p>
		{#if dormant.length > 0}<p class="text-xs text-amber-700 dark:text-amber-400">
				{workspace.t('ui.ws.roles.dormant', {
					products: dormant.map((key) => workspace.t(`ui.ws.roles.group_${key}`)).join(', '),
				})}
			</p>{/if}
	</header>

	{#if shown}<Tabs.Root bind:value={model.editor.tab}>
			<Tabs.List class="mobile-segments max-md:flex-wrap max-md:w-full">
				<Tabs.Trigger value="rights">{workspace.t('ui.ws.roles.tab_rights')}</Tabs.Trigger>
				<Tabs.Trigger value="members">
					{workspace.t('ui.ws.roles.tab_members')}<span class="bg-muted ms-1.5 rounded px-1.5 text-[11px] tabular-nums">
						{model.usage(shown.id)}
					</span>
				</Tabs.Trigger>
			</Tabs.List>
			<Tabs.Content value="rights" class="pt-3"><RoleRights {model} role={shown} /></Tabs.Content>
			<Tabs.Content value="members" class="pt-3"><RoleMembers {model} role={shown} /></Tabs.Content>
		</Tabs.Root>{:else}<RoleRights {model} role={null} />{/if}

	{#if model.editor.dirty || draft}
		<div
			{@attach actionBar}
			class="bg-background/95 sticky bottom-[calc(var(--mobile-nav-height)+0.75rem)] z-20 md:bottom-3 flex flex-wrap items-center gap-2 rounded-xl border px-4 py-2.5 shadow-lg backdrop-blur"
			role="region"
			aria-label={workspace.t('ui.ws.roles.unsaved')}
		>
			<span class="text-sm font-medium">{workspace.t(draft ? 'ui.ws.roles.unsaved_new' : 'ui.ws.roles.unsaved')}</span>
			<div class="ms-auto flex flex-wrap justify-end gap-2">
				<Button variant="outline" size="sm" onclick={() => model.discard(roles)}>
					{workspace.t('ui.ws.roles.discard')}
				</Button>
				<Button type="submit" size="sm" disabled={model.editor.busy || (draft && !model.editor.editing?.name.trim())}>
					{workspace.t('ui.save')}
				</Button>
			</div>
		</div>
	{/if}
</form>
<ConfirmDialog bind:request={confirm} />
