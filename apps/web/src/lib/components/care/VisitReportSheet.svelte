<script lang="ts">
	import ReportPrompt from './ReportPrompt.svelte';
	import { onMount } from 'svelte';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { confirmDiscard, type ConfirmRequest } from '#lib/state/confirmation';
	import FormField from '#lib/components/common/FormField.svelte';
	import { klvCategoryLabels } from '#lib/features/care/care-data';
	import type { ReportEntry, VisitReports } from '#lib/features/care/visit-reports.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		entry,
		reports,
		close,
		returnFocus,
	}: { entry: ReportEntry; reports: VisitReports; close: () => void; returnFocus: (saved: boolean) => void } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const current = $derived(reports.current(entry.visit.id, entry.visit.revision));
	const person = $derived(
		entry.assignee ?? workspace.t(entry.visit.assigneeId ? 'ui.ws.reserve.inactive' : 'ui.ws.care.no_assignee'),
	);
	const time = (stamp: string) =>
		workspace.i18n.format(new Date(stamp), { timeZone: reports.timeZone, hour: '2-digit', minute: '2-digit' });
	let text = $state('');
	let error = $state('');
	let confirm = $state<ConfirmRequest | null>(null);
	let open = $state(true);
	let saved = false;
	let field = $state<HTMLTextAreaElement | null>(null);
	onMount(() => {
		workspace.recordAccess.opened(entry.partyId, 'client');
	});
	function finish() {
		open = false;
	}
	function change(next: boolean) {
		if (next || reports.busy) return;
		if (!text.trim()) return finish();
		confirm = confirmDiscard(workspace, finish);
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!text.trim()) {
			error = workspace.t('ui.ws.validation.required');
			field?.focus();
			return;
		}
		if (!current || reports.busy || !workspace.session.can('spitex.write')) return;
		if (await workspace.run(() => reports.append(entry, text), { success: 'ui.ws.spitex.note_saved' })) {
			saved = true;
			finish();
		}
	}
</script>

<Sheet.Root
	bind:open={() => open, change}
	onOpenChangeComplete={(value) => {
		if (!value) close();
	}}
>
	<Sheet.Content
		closeLabel={workspace.t('ui.ws.close')}
		class="w-full data-[side=right]:sm:max-w-md"
		onCloseAutoFocus={(event) => {
			event.preventDefault();
			returnFocus(saved);
		}}
	>
		<Sheet.Header class="border-b">
			<Sheet.Title class="[overflow-wrap:anywhere]">{entry.client}</Sheet.Title>
			<Sheet.Description>
				{workspace.i18n.date(entry.day)} · {time(entry.visit.start)}–{time(entry.visit.end)}
				<br />{workspace.t(klvCategoryLabels[entry.category])}
			</Sheet.Description>
		</Sheet.Header>
		<div class="grid content-start gap-4 overflow-y-auto px-4 pb-6 text-sm">
			<p class="[overflow-wrap:anywhere]">{workspace.t('ui.ws.care.report_assignee', { name: person })}</p>
			{#if !current}
				<p role="status">{workspace.t('ui.ws.care.report_stale')}</p>
			{:else}
				{#if current.unclear}
					<div class="bg-muted rounded-lg p-3">
						<p class="font-medium">{workspace.t('ui.ws.care.unclear_report')}</p>
						<p class="mt-1">{workspace.t('ui.ws.care.unclear_hint')}</p>
					</div>
				{/if}
				{#if workspace.session.can('spitex.write')}
					<form method="post" aria-labelledby={uid + '-label'} class="grid gap-4" onsubmit={submit}>
						<h3 id={uid + '-label'} class="sr-only">{workspace.t('ui.ws.care.add_report')}</h3>
						<FormField
							id={uid}
							label={workspace.t('ui.ws.record.report_title')}
							feedback={{ error, hint: workspace.t('ui.ws.care.report_hint') }}
						>
							<Textarea
								id={uid}
								name="assessment"
								required
								rows={5}
								class="min-h-32 text-base"
								bind:ref={field}
								bind:value={text}
								oninput={() => (error = '')}
								readonly={reports.busy}
								aria-describedby={uid + (error ? '-error' : '-hint')}
							/>
							<div class="flex justify-end">
								<ReportPrompt {field} label={workspace.t('ui.ws.record.report_title')} disabled={reports.busy} />
							</div>
						</FormField>
						<Button type="submit" class="justify-self-end max-sm:min-h-12" disabled={reports.busy}>
							{workspace.t('ui.ws.care.save_report')}
						</Button>
					</form>
				{/if}
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
<ConfirmDialog bind:request={confirm} />
