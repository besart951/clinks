<!--
	The planner is the calendar's board of tasks now: links and bookmarks to /planner land there. A new task
	(`new=1`) opens there; an older link to one task (`task=…`) opens the task's own page. Without the planner, the
	address says why.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import { navigate, routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();

	onMount(() => {
		const session = workspace.session;
		if (!session.hasModule('planner') || !session.can('planner.read')) return;
		const asked = routeQuery(page.url);
		const task = asked.get('task');
		if (task) return void navigate(`/planner/${encodeURIComponent(task)}`, { replace: true });
		const query = new URLSearchParams({ view: 'board', types: 'tasks' });
		if (asked.get('new') === '1') query.set('new', '1');
		void navigate(`/calendar?${query}`, { replace: true });
	});
</script>

<ModuleGate module="planner" permission="planner.read" />
