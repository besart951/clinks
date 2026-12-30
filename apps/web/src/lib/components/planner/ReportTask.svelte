<script lang="ts">
	import { onMount } from 'svelte';
	import type { Task } from '@clinks/domain/tasks';
	import { Button } from '@clinks/ui/components/ui/button';
	import DetailHeader from '#lib/components/kit/DetailHeader.svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { taskBoardPath } from '#lib/features/calendar/calendar-views';
	import { appointmentPath } from '#lib/features/calendar/appointment-heading';
	import { useVisitPanel } from '#lib/features/calendar/visit-panel';
	import { Resource } from '#lib/state/resource.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { task, onClose }: { task: Task; onClose?: () => void } = $props();
	const workspace = useWorkspace();
	const session = workspace.session;
	const openVisit = useVisitPanel();
	const allowed = $derived(
		task.tenantId === session.tenantId &&
			task.reportRecipientId === session.user?.id &&
			session.can('planner.read') &&
			session.hasModule('spitex') &&
			session.can('spitex.read') &&
			session.can('calendar.read'),
	);
	const resource = new Resource(workspace.changes, ['appointments'], async () => {
		if (!allowed) return null;
		const [visit] = await workspace.api.appointments.list(
			(row) =>
				row.id === task.reportVisitId &&
				row.kind === 'spitex' &&
				row.tenantId === task.tenantId &&
				row.assigneeId === task.reportRecipientId &&
				row.status === 'done',
		);
		return visit ?? null;
	});
	onMount(() => resource.connect());
	let saving = $state(false);
	async function complete() {
		if (!allowed || saving || !session.can('planner.write') || task.status === 'done') return;
		saving = true;
		try {
			await workspace.run(() => workspace.api.tasks.update(task.id, task.revision, { status: 'done' }), {
				success: 'ui.ws.planner.completed',
				successParams: { title: task.title },
			});
		} finally {
			saving = false;
		}
	}
</script>

<AsyncView {resource}>
	{#snippet children(visit)}
		{#if allowed && visit && visit.id === task.reportVisitId}
			<DetailHeader
				header={{
					title: task.title,
					back: onClose ? undefined : { label: workspace.t('ui.ws.module.planner'), path: taskBoardPath },
					badges: [workspace.t(`ui.ws.task.status.${task.status}`)],
				}}
			/>
			<section class="bg-card grid gap-4 rounded-xl border p-4">
				<p class="text-sm font-medium tabular-nums">{workspace.i18n.dateTime(visit.start)}</p>
				<div class="flex flex-wrap gap-2">
					{#if openVisit}
						<Button
							class="min-h-11"
							onclick={() => {
								onClose?.();
								openVisit(visit);
							}}
						>
							{workspace.t('ui.ws.planner.report_visit')}
						</Button>
					{:else}
						<Button class="min-h-11" href={href(appointmentPath(visit))}>
							{workspace.t('ui.ws.planner.report_visit')}
						</Button>
					{/if}
					{#if task.status !== 'done' && session.can('planner.write')}
						<Button class="min-h-11" variant="outline" disabled={saving} onclick={complete}>
							{workspace.t('ui.ws.planner.report_complete')}
						</Button>
					{/if}
				</div>
			</section>
		{:else}
			<Forbidden />
		{/if}
	{/snippet}
</AsyncView>
