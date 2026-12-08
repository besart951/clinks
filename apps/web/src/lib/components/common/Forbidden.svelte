<script lang="ts">
	import Lock from '@lucide/svelte/icons/lock';
	import { Button } from '@clinks/ui/components/ui/button';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';
	import EmptyState from './EmptyState.svelte';

	const workspace = useWorkspace();
</script>

<!-- Never a dead end: the start page is open to every role. -->
<EmptyState
	icon={Lock}
	title={workspace.t('ui.ws.state.forbidden_title')}
	description={workspace.t('ui.ws.state.forbidden_text')}
>
	{#snippet action()}
		<Button variant="outline" href={href('/dashboard')}>{workspace.t('ui.ws.state.forbidden_back')}</Button>
	{/snippet}
</EmptyState>
