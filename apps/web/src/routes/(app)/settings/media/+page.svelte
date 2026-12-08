<script lang="ts">
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import type { MediaScope } from '@clinks/domain/media';
	import { Button } from '@clinks/ui/components/ui/button';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import MediaSettingsForm from '#lib/components/settings/MediaSettingsForm.svelte';
	import { configurableMediaScopes } from '#lib/features/settings/media';
	import { useWorkspace } from '#lib/workspace.svelte';
	const workspace = useWorkspace();
	const scopes = $derived(configurableMediaScopes(workspace));
	let selected = $state<MediaScope | null>(null);
	const scope = $derived(selected && scopes.includes(selected) ? selected : scopes[0]);
</script>

<svelte:head><title>{workspace.t('ui.ws.media.settings')} · CLinks</title></svelte:head>
{#if scope}
	<PageHeader title={workspace.t('ui.ws.media.settings')} description={workspace.t('ui.ws.media.settings_text')} />
	{#if scopes.length > 1}<nav class="mb-4 flex flex-wrap gap-1" aria-label={workspace.t('ui.ws.media.area')}>
			{#each scopes as area (area)}<Button
					variant={scope === area ? 'secondary' : 'ghost'}
					aria-current={scope === area ? 'page' : undefined}
					onclick={() => (selected = area)}
				>
					{workspace.t('ui.ws.module.' + area)}
				</Button>{/each}
		</nav>{/if}
	{#key [workspace.session.tenantId, workspace.session.user?.id, scope].join('/')}<MediaSettingsForm {scope} />{/key}
{:else}<Forbidden />{/if}
