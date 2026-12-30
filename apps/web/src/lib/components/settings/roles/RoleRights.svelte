<script lang="ts">
	import type { Role } from '@clinks/domain/tenancy';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Label } from '@clinks/ui/components/ui/label';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import RightControl from './RightControl.svelte';
	import RightLevel from '../RightLevel.svelte';
	import type { RolesModel } from '#lib/features/settings/roles.svelte';
	import type { GroupLevel, RightArea } from '#lib/features/settings/role-rights';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A role's rights in sections per product, with search, a filter per section and quick settings per section. */
	let { model, role }: { model: RolesModel; role: Role | null } = $props();
	const workspace = useWorkspace();
	/** A new role, or a role of the workspace's own; protected roles only show their rights. */
	const editable = $derived(role === null || model.editor.editable(role));
	const label = (area: RightArea) => workspace.t(`ui.ws.roles.area_${area.area}`);
	let expanded = $state(false);
	const activeFilters = $derived(
		Number(model.onlyActive) + Number(model.group !== null) + Number(!!model.rightSearch.trim()),
	);
	const quick = [
		{ level: 'none', key: 'ui.ws.roles.group_none' },
		{ level: 'read', key: 'ui.ws.roles.group_read' },
		{ level: 'full', key: 'ui.ws.roles.group_full' },
	] as const satisfies readonly { level: GroupLevel; key: string }[];
</script>

<div class="space-y-3">
	<Button
		type="button"
		class="lg:hidden"
		variant="outline"
		size="sm"
		aria-expanded={expanded}
		aria-controls="rights-filters"
		onclick={() => (expanded = !expanded)}
	>
		<SlidersHorizontal class="size-4" />{activeFilters
			? workspace.t('ui.ws.filter.button_active', { count: activeFilters })
			: workspace.t('ui.ws.filter.button')}
	</Button>
	<div id="rights-filters" class="space-y-2 {expanded ? '' : 'max-lg:hidden'}">
		<div class="flex flex-wrap items-center gap-2">
			<SearchInput
				bind:value={model.rightSearch}
				label={workspace.t('ui.ws.roles.search_rights')}
				class="min-w-48 flex-1"
			/>
			<div class="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
				<Switch id="only-active" bind:checked={model.onlyActive} />
				<Label for="only-active" class="text-xs">{workspace.t('ui.ws.roles.only_active')}</Label>
			</div>
		</div>
		<div class="flex flex-wrap gap-1.5" role="group" aria-label={workspace.t('ui.ws.roles.sections')}>
			<Button
				size="xs"
				variant={model.group === null ? 'default' : 'outline'}
				aria-pressed={model.group === null}
				onclick={() => (model.group = null)}
			>
				{workspace.t('ui.ws.roles.all_sections')}
			</Button>
			{#each model.groups as group (group.product)}
				<Button
					size="xs"
					variant={model.group === group.product ? 'default' : 'outline'}
					aria-pressed={model.group === group.product}
					onclick={() => (model.group = group.product)}
				>
					{workspace.t(`ui.ws.roles.group_${group.product}`)}
				</Button>
			{/each}
		</div>
	</div>
	{#each model.shownGroups(role, label) as group (group.product)}
		{@const all = model.groups.find((candidate) => candidate.product === group.product)!.areas}
		<section class="bg-card overflow-hidden rounded-xl border" aria-labelledby="rights-{group.product}">
			<header class="flex flex-wrap items-center gap-2 border-b px-3 py-2">
				<ShieldCheck class="text-muted-foreground size-4" />
				<h3 id="rights-{group.product}" class="text-sm font-semibold">
					{workspace.t(`ui.ws.roles.group_${group.product}`)}
				</h3>
				<span class="text-muted-foreground rounded border px-1.5 text-[11px] tabular-nums">
					{workspace.t('ui.ws.roles.active_count', { active: model.active(role, all), total: all.length })}
				</span>
				{#if editable}
					<div
						class="ms-auto flex gap-1"
						role="group"
						aria-label={workspace.t('ui.ws.roles.quick', { group: workspace.t(`ui.ws.roles.group_${group.product}`) })}
					>
						{#each quick as option (option.level)}
							<Button
								variant="ghost"
								size="xs"
								class="text-muted-foreground"
								onclick={() => model.editor.setGroup(role, all, option.level)}
							>
								{workspace.t(option.key)}
							</Button>
						{/each}
					</div>
				{/if}
			</header>
			<ul class="divide-y">
				{#each group.areas as area (area.area)}
					<li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
						<div class="min-w-0 flex-1">
							<p class="text-sm font-medium">{label(area)}</p>
							<p class="text-muted-foreground text-xs">{workspace.t(`ui.ws.roles.area_hint_${area.area}`)}</p>
						</div>
						<!-- A protected role shows its reach as text, not as switches that do nothing. -->
						{#if editable || !role}<RightControl
								{area}
								level={model.level(role, area)}
								label={label(area)}
								onchange={(level) => model.editor.setLevel(role, area, level)}
							/>{:else}<RightLevel {role} {area} />{/if}
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<p class="text-muted-foreground rounded-xl border border-dashed p-6 text-center text-sm">
			{workspace.t('ui.ws.roles.no_rights')}
		</p>
	{/each}
	{#if model.hiddenProducts.length > 0}
		<p class="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2 text-xs">
			{workspace.t('ui.ws.roles.hidden_products', {
				products: model.hiddenProducts.map((key) => workspace.t(`ui.ws.roles.group_${key}`)).join(', '),
			})}
			<a
				class="touch-target text-foreground inline-flex min-h-6 items-center rounded-sm underline underline-offset-2 pointer-coarse:min-h-8"
				href={href('/settings/billing')}
			>
				{workspace.t('ui.ws.roles.book_more')}
			</a>
		</p>
	{/if}
</div>
