<!--
	The web app's error log for the operator: unhandled errors as devices report them, grouped by fault and app
	version, the most recent first. The stack opens under the message.
-->
<script lang="ts">
	import Activity from '@lucide/svelte/icons/activity';

	import { onMount } from 'svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import ResponsiveTable, { type Column } from '#lib/components/common/ResponsiveTable.svelte';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import type { ClientErrorGroup } from '#lib/data/error-log';
	import { Resource } from '#lib/state/resource.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const resource = new Resource(workspace.changes, [], () => workspace.errorLog.list());
	onMount(() => resource.connect());

	const columns: Column<ClientErrorGroup>[] = [
		{ id: 'message', label: workspace.t('ui.ws.admin.errors.fault'), cell: fault, kind: 'primary' },
		{ id: 'path', label: workspace.t('ui.ws.admin.errors.page'), cell: path, empty: (row) => !row.path },
		{ id: 'version', label: workspace.t('ui.ws.admin.errors.version'), cell: version, from: 'lg' },
		{ id: 'count', label: workspace.t('ui.ws.admin.errors.count'), cell: count, align: 'end' },
		{ id: 'last', label: workspace.t('ui.ws.admin.errors.last_seen'), cell: lastSeen },
	];
</script>

{#snippet fault(row: ClientErrorGroup)}
	{#if row.stack}
		<details class="min-w-0">
			<summary class="cursor-pointer font-medium [overflow-wrap:anywhere]">{row.message}</summary>
			<pre
				class="bg-muted mt-2 max-h-60 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{row.stack}</pre>
		</details>
	{:else}
		<span class="font-medium [overflow-wrap:anywhere]">{row.message}</span>
	{/if}
{/snippet}
{#snippet path(row: ClientErrorGroup)}<span class="font-mono text-xs [overflow-wrap:anywhere]">
		{row.path}
	</span>{/snippet}
{#snippet version(row: ClientErrorGroup)}<span class="font-mono text-xs [overflow-wrap:anywhere]">
		{row.version}
	</span>{/snippet}
{#snippet count(row: ClientErrorGroup)}<span class="tabular-nums">{row.count}</span>{/snippet}
{#snippet lastSeen(row: ClientErrorGroup)}
	<time datetime={row.lastSeenAt} class="whitespace-nowrap">{workspace.i18n.dateTime(row.lastSeenAt)}</time>
{/snippet}

<section class="bg-card min-w-0 space-y-3 rounded-[var(--detail-radius)] border p-3" aria-labelledby="platform-errors">
	<div>
		<h2 id="platform-errors" class="flex items-center gap-2 text-sm leading-8 font-semibold">
			<Activity class="size-4" aria-hidden="true" />
			{workspace.t('ui.ws.admin.errors.title')}
		</h2>
		<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.admin.errors.text')}</p>
	</div>
	<AsyncView {resource}>
		{#snippet children(groups)}
			{#if groups.length}
				<ResponsiveTable
					rows={groups}
					definition={{ key: (row) => row.id, columns, label: workspace.t('ui.ws.admin.errors.title') }}
				/>
			{:else}
				<EmptyState icon={CircleCheck} title={workspace.t('ui.ws.admin.errors.none')} />
			{/if}
		{/snippet}
	</AsyncView>
</section>
