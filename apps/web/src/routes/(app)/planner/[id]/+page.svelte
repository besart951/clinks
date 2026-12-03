<script lang="ts">
	import { page } from '$app/state';
	import type { Task } from '@clinks/domain/types';
	import TaskDetail from '#lib/components/planner/TaskDetail.svelte';
</script>

{#key page.params.id}
	<TaskDetail id={page.params.id as Task['id']} />
{/key}
