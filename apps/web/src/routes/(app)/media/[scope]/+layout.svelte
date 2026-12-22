<script lang="ts">
	import { page } from '$app/state';
	import { isMediaScope, mediaPermission } from '@clinks/domain/media';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { Snippet } from 'svelte';
	let { children }: { children: Snippet } = $props();
	const offers = $derived(page.route.id?.endsWith('/offers'));
	import PhysioStudio from '#lib/components/media/PhysioStudio.svelte';
	import EditorialWorkspace from '#lib/components/media/EditorialWorkspace.svelte';
	const workspace = useWorkspace();
	const scope = $derived(page.params.scope);
</script>

<!-- Keep just this editor alive between its two tabs. Split by account, role and library. -->
{#if isMediaScope(scope) && workspace.session.hasModule(scope) && (workspace.session.can(mediaPermission(scope, 'edit')) || workspace.session.can(mediaPermission(scope, 'publish')))}
	{#key [workspace.session.tenantId, workspace.session.user?.id, scope, workspace.session.can(mediaPermission(scope, 'edit'))].join('/')}<div
			hidden={offers}
		>
			{#if scope === 'physio' && workspace.session.can('physio.media.edit')}<PhysioStudio />{:else}<EditorialWorkspace
					{scope}
				/>{/if}
		</div>{/key}
{/if}
{@render children()}
