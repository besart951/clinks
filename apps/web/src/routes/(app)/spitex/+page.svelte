<!--
	The planning is the calendar's view «Team» now: links and bookmarks to /spitex land there, with their day.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { navigate, routeQuery } from '#lib/navigation';

	onMount(() => {
		const query = routeQuery(page.url);
		query.set('view', 'team');
		void navigate(`/calendar?${query}`, { replace: true });
	});
</script>
