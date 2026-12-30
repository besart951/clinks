<script lang="ts">
	import SectionNav from '#lib/components/common/SectionNav.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
</script>

<SectionNav
	label={workspace.t('ui.ws.module.spitex')}
	links={[
		{ path: '/spitex/clients', label: 'ui.ws.spitex.clients' },
		{ path: '/spitex/services', label: 'ui.ws.spitex.services' },
		{ path: '/spitex/time', label: 'ui.ws.spitex.time_tracking' },
	]}
/>
