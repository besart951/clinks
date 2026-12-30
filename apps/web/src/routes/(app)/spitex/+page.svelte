<!--
	The planning is the calendar's view «Team» now: links and bookmarks to /spitex land there, with their day. Where
	Spitex is not booked, the address says so (and leads an owner to the subscription) instead.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import { navigate, routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();

	onMount(() => {
		if (!workspace.session.hasModule('spitex')) return;
		const query = routeQuery(page.url);
		query.set('view', 'team');
		void navigate(`/calendar?${query}`, { replace: true });
	});
</script>

<ModuleGate module="spitex" />
