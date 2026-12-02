<script lang="ts">
	import type { MediaScope } from '@clinks/domain/media';
	import { Button } from '@clinks/ui/components/ui/button';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import MediaSettingsForm from '#lib/components/settings/MediaSettingsForm.svelte';
	import { configurableMediaScopes } from '#lib/features/settings/media';
	import { useWorkspace } from '#lib/workspace.svelte';
	const w = useWorkspace();
	const scopes = $derived(configurableMediaScopes(w));
	let selected = $state<MediaScope | null>(null);
	const scope = $derived(selected && scopes.includes(selected) ? selected : scopes[0]);
</script>

<svelte:head><title>{w.t('ui.ws.media.settings')} · CLinks</title></svelte:head>
{#if scope}
	<h1 class="mb-4 text-3xl font-semibold">{w.t('ui.ws.media.settings')}</h1>
	{#if scopes.length > 1}<nav class="mb-4 flex flex-wrap gap-1" aria-label={w.t('ui.ws.media.area')}>
			{#each scopes as area (area)}<Button
					variant={scope === area ? 'secondary' : 'ghost'}
					aria-current={scope === area ? 'page' : undefined}
					onclick={() => (selected = area)}
				>
					{w.t('ui.ws.module.' + area)}
				</Button>{/each}
		</nav>{/if}
	{#key [w.session.tenantId, w.session.user?.id, scope].join('/')}<MediaSettingsForm {scope} />{/key}
{:else}<Forbidden />{/if}
