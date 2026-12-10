<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import type { Role } from '@clinks/domain/tenancy';
	import * as Card from '@clinks/ui/components/ui/card';
	import RightLevel from '../RightLevel.svelte';
	import RoleCaption from '../RoleCaption.svelte';
	import type { RolesModel } from '#lib/features/settings/roles.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** All roles side by side, area by area; a role's name opens it in the detail view. */
	let { model, roles, onopen }: { model: RolesModel; roles: Role[]; onopen: (role: Role) => void } = $props();
	const workspace = useWorkspace();
</script>

<Card.Root>
	<Card.Content class="overflow-x-auto">
		<table class="w-full min-w-[560px] text-sm">
			<caption class="sr-only">{workspace.t('ui.ws.roles.matrix')}</caption>
			<thead>
				<tr class="border-b">
					<th class="bg-card sticky left-0 z-10 py-2 pr-4 text-left font-medium">{workspace.t('ui.ws.roles.area')}</th>
					{#each roles as role (role.id)}<th class="px-2 py-2 text-center align-top font-medium">
							<button class="hover:underline" onclick={() => onopen(role)}>
								{role.name}
							</button>{#if role.kind !== 'custom'}<Lock
									class="text-muted-foreground ml-1 inline size-3"
									aria-label={workspace.t('ui.ws.roles.protected')}
								/>{/if}
							<RoleCaption {model} {role} />
						</th>{/each}
				</tr>
			</thead>
			{#each model.groups as group (group.product)}
				<tbody>
					<tr>
						<th
							scope="rowgroup"
							colspan={roles.length + 1}
							class="bg-card text-muted-foreground sticky left-0 pt-4 pb-1 text-left text-xs font-medium"
						>
							{workspace.t(`ui.ws.roles.group_${group.product}`)}
						</th>
					</tr>
					{#each group.areas as area (area.area)}
						<tr class="border-b last:border-0">
							<th scope="row" class="bg-card sticky left-0 z-10 py-2 pr-4 text-left font-normal">
								{workspace.t(`ui.ws.roles.area_${area.area}`)}
							</th>
							{#each roles as role (role.id)}
								<td class="px-2 py-2 text-center"><RightLevel {role} {area} /></td>
							{/each}
						</tr>
					{/each}
				</tbody>
			{/each}
		</table>
	</Card.Content>
</Card.Root>
