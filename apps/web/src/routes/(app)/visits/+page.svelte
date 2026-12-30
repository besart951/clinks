<!--
	«Meine Einsätze» is the calendar's list of one's own visits now: links, bookmarks and notifications (with their
	`week`) land there. Where Spitex is not booked, the address says so instead.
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
		const week = routeQuery(page.url).get('week');
		const query = new URLSearchParams({ view: 'list', mine: '1' });
		if (week && /^\d{4}-\d{2}-\d{2}$/.test(week)) query.set('date', week);
		void navigate(`/calendar?${query}`, { replace: true });
	});
</script>

<ModuleGate module="spitex" />
