<script lang="ts">
	import { untrack, tick } from 'svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { VisitNeed } from '@clinks/domain/care';
	import { planCommand, type PlanChange, type PlanResult } from '@clinks/contracts/tour';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { newTreatment, treatmentRows, type TreatmentRow } from '#lib/features/spitex/treatment';
	import TreatmentFields from './TreatmentFields.svelte';
	import { addDays, isoWeekday } from '@clinks/domain/dates';
	let {
		partyId,
		from,
		source,
		close,
	}: {
		partyId: string;
		from: string;
		source: { needs: VisitNeed[]; visits?: Appointment[]; name?: string };
		close: () => void;
	} = $props();
	const workspace = useWorkspace();
	const initial = untrack(() =>
		treatmentRows(from, source.needs, source.visits ?? [], workspace.session.tenant?.timeZone ?? 'Europe/Zurich'),
	);
	const counts = ['updated', 'created', 'removed', 'protected'] as const;
	const original = new Map(initial.map((r) => [r.id, JSON.stringify(r.values)]));
	let rows = $state(initial);
	let busy = $state(false);
	let review = $state.raw<PlanResult | null>(null);
	let body: HTMLDivElement;
	const changes = $derived<PlanChange[]>(
		rows
			.filter((r) => r.removed || JSON.stringify(r.values) !== original.get(r.id))
			.map(({ id, revision, single, removed, values }) => ({ id, revision, single, values: removed ? null : values })),
	);
	const cmd = $derived(planCommand.safeParse({ partyId, from, changes, token: review?.token ?? null }));
	async function add(copy?: TreatmentRow) {
		const row = newTreatment(from, copy ? $state.snapshot(copy.values) : undefined);
		if (copy?.single)
			Object.assign(row.values, {
				intervalDays: null,
				intervalWeeks: 1,
				weekdays: [isoWeekday(from)],
				endsOn: addDays(from, 27),
			});
		rows.push(row);
		await tick();
		body.querySelector<HTMLInputElement>('article:last-of-type input')?.focus();
	}
	function remove(row: TreatmentRow) {
		if (row.revision) row.removed = !row.removed;
		else rows = rows.filter((r) => r !== row);
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !cmd.success) return;
		busy = true;
		const command = cmd.data;
		try {
			const result = await workspace.run(
				() => workspace.capacity.revise(command),
				review ? { success: 'ui.ws.calendar.saved' } : {},
			);
			if (result && review) close();
			else review = result;
		} finally {
			busy = false;
		}
	}
</script>

<Sheet.Root
	open
	onOpenChange={(open) => {
		if (!open && !busy) close();
	}}
>
	<Sheet.Content class="w-full gap-0 data-[side=right]:sm:max-w-xl" closeLabel={workspace.t('ui.ws.close')}>
		<Sheet.Header class="border-b">
			<Sheet.Title>
				{[workspace.t('ui.ws.tour.plan'), source.name].filter(Boolean).join(' · ')}
			</Sheet.Title>
			<Sheet.Description>
				{workspace.t('ui.ws.tour.from', { date: workspace.i18n.date(from) })} · {workspace.session.tenant?.timeZone}
			</Sheet.Description>
		</Sheet.Header>
		<form class="flex min-h-0 flex-1 flex-col" onsubmit={submit}>
			<div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" bind:this={body} inert={busy}>
				{#if review}
					<h3 class="font-medium">{workspace.t('ui.ws.tour.preview')}</h3>
					<dl class="divide-y rounded-lg border px-3 text-sm">
						{#each counts as key (key)}
							<div class="flex justify-between gap-3 py-3">
								<dt>{workspace.t(`ui.ws.tour.${key}`)}</dt>
								<dd class="font-semibold tabular-nums">
									{review[key]}
								</dd>
							</div>
						{/each}
					</dl>
					{#each changes as c (c.id)}
						<p class="text-sm wrap-anywhere">
							{c.values
								? c.values.title + ' · ' + c.values.startTime
								: workspace.t('ui.ws.tour.removed') + ' · ' + rows.find((r) => r.id === c.id)?.values.title}
						</p>
					{/each}
				{:else}
					{#each rows as row, i (row.id)}
						<article class="grid gap-3 rounded-lg border p-3">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="me-auto font-medium wrap-anywhere">
									{row.removed
										? row.values.title
										: workspace.t(row.single ? 'ui.ws.tour.single' : 'ui.ws.tour.series', { count: i + 1 })}
								</h3>
								{#if !row.removed}<Button type="button" variant="outline" size="sm" onclick={() => add(row)}>
										{workspace.t('ui.ws.tour.copy')}
									</Button>{/if}
								<Button type="button" variant="ghost" size="sm" onclick={() => remove(row)}>
									{workspace.t(row.removed ? 'ui.ws.undo' : 'ui.ws.tour.remove')}
								</Button>
							</div>
							{#if !row.removed}<TreatmentFields bind:v={row.values} single={row.single} {from} />
							{:else}<p class="text-destructive text-sm">{workspace.t('ui.ws.tour.removing')}</p>{/if}
						</article>
					{/each}
					<Button variant="outline" class="w-full" type="button" onclick={() => add()}>
						{workspace.t('ui.ws.tour.add')}
					</Button>
				{/if}
			</div>
			<Sheet.Footer class="border-t">
				{#if changes.length && !cmd.success}<p role="alert" class="text-destructive text-sm">
						{workspace.t('ui.ws.tour.invalid')}
					</p>{/if}
				<Button type="submit" disabled={busy || !cmd.success}>
					{workspace.t(review ? 'ui.ws.tour.apply' : 'ui.ws.tour.preview')}
				</Button>
				<Button type="button" variant="outline" disabled={busy} onclick={() => (review ? (review = null) : close())}>
					{workspace.t(review ? 'ui.ws.tour.back' : 'ui.ws.cancel')}
				</Button>
			</Sheet.Footer>
		</form>
	</Sheet.Content>
</Sheet.Root>
