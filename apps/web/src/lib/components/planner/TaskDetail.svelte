<script lang="ts">
	import { onMount } from 'svelte';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button } from '@clinks/ui/components/ui/button';
	import SideCard from '@clinks/ui/kit/SideCard.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import UnsavedChangesGuard from '#lib/components/common/UnsavedChangesGuard.svelte';
	import CommentThread from '#lib/components/collaboration/CommentThread.svelte';
	import AttachmentPanel from '#lib/components/collaboration/AttachmentPanel.svelte';
	import ObjectTimeline from '#lib/components/collaboration/ObjectTimeline.svelte';
	import DetailHeader from '#lib/components/kit/DetailHeader.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import TaskMainFields from '#lib/components/planner/TaskMainFields.svelte';
	import TaskMetaFields from '#lib/components/planner/TaskMetaFields.svelte';
	import ReportTask from './ReportTask.svelte';
	import TaskValues from '#lib/components/planner/TaskValues.svelte';
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import { fieldMode } from '@clinks/domain/field-mode';
	import { TaskFormModel } from '#lib/features/planner/task-form.svelte';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { loadPartyViews, partyTableNames } from '#lib/data/parties/directory';
	import { Resource } from '#lib/state/resource.svelte';
	import type { Task } from '@clinks/domain/tasks';
	import { navigate } from '#lib/navigation';
	import { taskBoardPath } from '#lib/features/calendar/calendar-views';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	let { id, onClose }: { id: Task['id']; onClose?: () => void } = $props();
	const people = new PeopleDirectory(workspace);
	const form = new TaskFormModel(workspace);
	/** Who may only read the task sees it as text, not as a locked form. */
	const canWrite = $derived(fieldMode(workspace.session, 'planner.write') === 'edit');
	let confirm = $state<ConfirmRequest | null>(null);
	const resource = new Resource(workspace.changes, [...partyTableNames, 'tasks'], async () => {
		const [task, contacts] = await Promise.all([
			workspace.api.tasks.get(id),
			workspace.session.can('contacts.read') ? loadPartyViews(workspace) : Promise.resolve([]),
		]);
		adopt(task);
		return { task, contacts };
	});

	onMount(() => resource.connect());

	/** Shows the stored task, and changes others make to it, as long as nothing is being edited here. */
	function adopt(task: Task) {
		if (!form.original || (!form.dirty && task.revision !== form.original.revision)) form.start(task);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		await form.save();
	}

	/** Carries `then` out, after asking when changes would be lost. */
	export function leave(then: () => void) {
		if (!form.dirty || !canWrite) return then();
		confirm = {
			title: workspace.t('ui.ws.unsaved.title'),
			description: workspace.t('ui.ws.unsaved.text'),
			confirmLabel: workspace.t('ui.ws.unsaved.discard'),
			destructive: true,
			onConfirm: then,
		};
	}

	export function requestClose() {
		if (onClose) leave(onClose);
	}

	function askDelete() {
		confirm = {
			title: workspace.t('ui.ws.planner.delete_title'),
			description: workspace.t('ui.ws.planner.delete_text', { title: form.original?.title ?? '' }),
			confirmLabel: workspace.t('ui.ws.delete'),
			destructive: true,
			onConfirm: async () => {
				if (!(await form.remove())) return;
				if (onClose) onClose();
				else await navigate(taskBoardPath);
			},
		};
	}
</script>

<svelte:head>
	{#if !onClose}<title>{form.original?.title ?? workspace.t('ui.ws.module.planner')} · CLinks</title>{/if}
</svelte:head>

<ModuleGate module="planner" permission="planner.read">
	<div class="@container/task">
		<AsyncView {resource} skeleton="detail">
			{#if resource.data?.task.reportVisitId}
				<ReportTask task={resource.data.task} {onClose} />
			{:else if form.original}
				{@const task = form.original}
				<DetailHeader
					header={{
						title: task.title,
						back: onClose ? undefined : { label: workspace.t('ui.ws.module.planner'), path: taskBoardPath },
						meta: [workspace.t('ui.ws.planner.updated', { time: workspace.i18n.relative(task.updatedAt) })],
						badges: [
							workspace.t(`ui.ws.task.status.${task.status}`),
							workspace.t(`ui.ws.task.priority.${task.priority}`),
						],
					}}
				>
					{#snippet actions()}
						{#if canWrite}
							<Button variant="ghost" class="text-destructive" onclick={askDelete}>
								<Trash2 class="size-4" />{workspace.t('ui.ws.delete')}
							</Button>
							<Button type="submit" form="task-main" disabled={form.busy || !form.dirty}>
								{workspace.t('ui.save')}
							</Button>
						{:else}
							<AccessLabel access="view" />
						{/if}
					{/snippet}
				</DetailHeader>

				<div class="grid items-start gap-6 @[58rem]/task:grid-cols-[minmax(0,1fr)_340px]">
					<div class="grid min-w-0 gap-6">
						{#if canWrite}
							<form
								id="task-main"
								class="bg-card grid gap-4 rounded-xl border p-5 shadow-[var(--shadow-sm)]"
								onsubmit={submit}
								novalidate
							>
								<fieldset disabled={form.busy} class="grid gap-4">
									<TaskMainFields {form} />
								</fieldset>
							</form>
						{:else}
							<section class="bg-card grid gap-4 rounded-xl border p-5 shadow-[var(--shadow-sm)]">
								<TaskValues {task} part="main" />
							</section>
						{/if}
					</div>
					<aside
						class="grid gap-4 @[58rem]/task:col-start-2 @[58rem]/task:row-span-2 @[58rem]/task:row-start-1 @[58rem]/task:sticky @[58rem]/task:top-4"
					>
						<SideCard card={{ title: workspace.t('ui.ws.planner.details') }}>
							{#if canWrite}
								<!-- Its own form, so Enter in these fields saves too; the header button submits the main one. -->
								<form class="grid gap-4" onsubmit={submit} novalidate>
									<fieldset disabled={form.busy} class="grid gap-4">
										<TaskMetaFields {form} {people} contacts={resource.data?.contacts ?? []} />
									</fieldset>
								</form>
							{:else}
								<TaskValues {task} part="meta" {people} contacts={resource.data?.contacts ?? []} />
							{/if}
						</SideCard>
						<SideCard card={{ title: workspace.t('ui.ws.documents.attachments') }}>
							<AttachmentPanel target={{ kind: 'task', id: task.id }} />
						</SideCard>
					</aside>
					<div class="grid min-w-0 gap-6">
						<section class="bg-card grid gap-3 rounded-xl border p-5 shadow-[var(--shadow-sm)]">
							<h2 class="text-sm font-semibold">{workspace.t('ui.ws.comments.title')}</h2>
							{#key task.id}<CommentThread
									target={{ kind: 'task', id: task.id }}
									context={{ label: task.title, path: `/planner/${task.id}` }}
									{people}
								/>{/key}
						</section>
						{#if workspace.session.can('audit.read')}
							<section class="bg-card grid gap-3 rounded-xl border p-5 shadow-[var(--shadow-sm)]">
								<h2 class="text-sm font-semibold">{workspace.t('ui.ws.nav.activity')}</h2>
								<ObjectTimeline targetId={task.id} {people} />
							</section>
						{/if}
					</div>
				</div>
			{/if}
		</AsyncView>
	</div>
</ModuleGate>

<UnsavedChangesGuard dirty={form.dirty && canWrite} />
<ConfirmDialog bind:request={confirm} />
