<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import type { Role } from '@clinks/domain/tenancy';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import type { RolesModel } from '#lib/features/settings/roles.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The roles by kind, searchable; the chosen one opens on the right. */
	let {
		model,
		roles,
		selected,
		onselect,
	}: { model: RolesModel; roles: Role[]; selected: Role | null; onselect: (role: Role) => void } = $props();
	const workspace = useWorkspace();
</script>

<nav class="space-y-4" aria-label={workspace.t('ui.ws.settings.roles')}>
	<SearchInput bind:value={model.roleSearch} label={workspace.t('ui.ws.roles.search_roles')} />
	{#each model.listed(roles) as part (part.section)}
		{#if part.roles.length > 0}
			<section aria-labelledby="roles-{part.section}">
				<h3
					id="roles-{part.section}"
					class="text-muted-foreground mb-1 flex justify-between px-2 text-[11px] font-semibold tracking-wide uppercase"
				>
					{workspace.t(`ui.ws.roles.section_${part.section}`)}<span class="tabular-nums">{part.roles.length}</span>
				</h3>
				<ul class="space-y-0.5">
					{#each part.roles as role (role.id)}
						{@const chips = model.productsOf(role)}
						<li>
							<button
								type="button"
								class="hover:bg-accent w-full rounded-md border border-transparent px-2 py-1.5 text-left text-sm aria-current:border-border aria-current:bg-accent"
								aria-current={selected?.id === role.id ? 'true' : undefined}
								onclick={() => onselect(role)}
							>
								<span class="flex items-center gap-1.5">
									<span class="min-w-0 flex-1 truncate font-medium">{role.name}</span>
									{#if role.kind !== 'custom'}<Lock
											class="text-muted-foreground size-3"
											aria-label={workspace.t('ui.ws.roles.protected')}
										/>{/if}
									<span class="text-muted-foreground shrink-0 text-xs tabular-nums">
										{workspace.t('ui.ws.roles.members_short', { count: model.usage(role.id) })}
									</span>
								</span>
								{#if chips.length > 0}
									<span class="mt-1 flex flex-wrap gap-1">
										{#each chips as product (product)}
											<span class="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px]">
												{workspace.t(`ui.ws.roles.group_${product}`)}
											</span>
										{/each}
									</span>
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/each}
</nav>
