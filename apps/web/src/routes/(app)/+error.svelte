<!--
	A page of the workspace did not open, inside the navigation that still works. Mostly its code is missing: the device
	went offline before the service worker had stored the app. Reloading helps only with a connection.
-->
<script lang="ts">
	import ErrorState from '#lib/components/common/ErrorState.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const offline = $derived(workspace.network.offline);
</script>

<ErrorState
	title={workspace.t(offline ? 'ui.ws.state.page_offline_title' : 'ui.ws.state.page_error_title')}
	message={workspace.t(offline ? 'ui.ws.state.page_offline_text' : 'ui.ws.state.page_error_text')}
	onRetry={offline ? undefined : () => location.reload()}
/>
