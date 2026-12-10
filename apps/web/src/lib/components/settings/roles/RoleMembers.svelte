<script lang="ts">
	import type { Role } from '@clinks/domain/tenancy';
	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import type { RolesModel } from '#lib/features/settings/roles.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Who has the role; changing someone's role happens under Team. */
	let { model, role }: { model: RolesModel; role: Role } = $props();
	const workspace = useWorkspace();
	const members = $derived(model.members(role.id));
</script>

{#if members.length > 0}
	<ul class="bg-card divide-y rounded-xl border">
		{#each members as member (member.membership.id)}
			<li>
				<a class="hover:bg-accent flex items-center gap-3 px-4 py-2.5" href={href(`/team/${member.user.id}`)}>
					<PersonAvatar
						person={{
							name: `${member.user.firstName} ${member.user.lastName}`,
							avatarColor: member.user.avatarColor,
							avatarDataUrl: member.user.avatarDataUrl,
						}}
					/>
					<span class="min-w-0 flex-1">
						<span class="block truncate text-sm font-medium">{member.user.firstName} {member.user.lastName}</span>
						<span class="text-muted-foreground block truncate text-xs">{member.user.email}</span>
					</span>
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-muted-foreground rounded-xl border border-dashed p-6 text-center text-sm">
		{workspace.t('ui.ws.roles.no_members')}
	</p>
{/if}
<p class="text-muted-foreground mt-2 text-xs">
	{workspace.t('ui.ws.roles.members_hint')}
	<a class="text-foreground underline" href={href('/settings/team')}>{workspace.t('ui.ws.settings.team')}</a>
</p>
