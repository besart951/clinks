<script lang="ts">
	import Route from '@lucide/svelte/icons/route';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Clock from '@lucide/svelte/icons/clock';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import FileText from '@lucide/svelte/icons/file-text';
	import Sheet from '@lucide/svelte/icons/sheet';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { reportSpans, reportTemplates } from '@clinks/domain/spitex-report';
	import { untrack } from 'svelte';
	import type { UserId } from '@clinks/domain/ids';
	import type { CalendarPeriod } from '#lib/features/calendar/calendar-period.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { reportNames } from '#lib/features/spitex/report-names';
	import { SpitexReportModel } from '#lib/features/spitex/report.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * «Drucken / Exportieren» of the Spitex plan: which printout, for a day, a week or a month, for whom; then a
	 * PDF or an Excel table. `own`: a staff member's own plan, without choosing people.
	 */
	let {
		open = $bindable(false),
		period,
		audience,
	}: {
		open: boolean;
		period: CalendarPeriod;
		audience: 'own' | { staff: Person[]; hidden: UserId[] };
	} = $props();
	const workspace = useWorkspace();
	const own = $derived(audience === 'own');
	const people = $derived(audience === 'own' ? [] : audience.staff);
	// Take a snapshot on opening. A directory refresh must not reset edits to the export.
	function startReport() {
		const hidden = audience === 'own' ? [] : audience.hidden;
		return new SpitexReportModel(workspace, {
			anchor: period.anchor,
			span: period.unit,
			own,
			chosen: hidden.length ? people.filter(({ id }) => !hidden.includes(id)).map(({ id }) => id) : undefined,
		});
	}
	const model = $derived(open ? untrack(startReport) : null);
	const icons = { tour: Route, grid: LayoutGrid, client: UserRound, hours: Clock };
	/** Staff print their own tour and hours; the team grid and the client plans are for planners. */
	const templates = $derived(
		own ? reportTemplates.filter((template) => template === 'tour' || template === 'hours') : reportTemplates,
	);
	const labels = $derived(
		reportNames(
			people.map(({ id, name }) => ({ id, name: name.trim() || workspace.t('ui.ws.spitex.report.unknown') })),
			workspace.t('ui.ws.spitex.report.open'),
		),
	);
</script>

<Dialog.Root bind:open>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
		{#if model}
			<Dialog.Header>
				<Dialog.Title>{workspace.t('ui.ws.spitex.report.title')}</Dialog.Title>
				<Dialog.Description>{workspace.t('ui.ws.spitex.report.text')}</Dialog.Description>
			</Dialog.Header>

			<fieldset class="space-y-2">
				<legend class="mb-1 text-sm font-medium">{workspace.t('ui.ws.spitex.report.template_label')}</legend>
				<div
					class="grid gap-2 sm:grid-cols-2"
					role="radiogroup"
					aria-label={workspace.t('ui.ws.spitex.report.template_label')}
				>
					{#each templates as template (template)}
						{@const Icon = icons[template]}
						<button
							type="button"
							role="radio"
							aria-checked={model.template === template}
							class="hover:bg-muted/60 aria-checked:border-primary aria-checked:bg-primary/5 flex items-start gap-3 rounded-lg border p-3 text-left"
							onclick={() => (model.template = template)}
						>
							<Icon class="text-muted-foreground mt-0.5 size-4 shrink-0" />
							<span>
								<span class="block text-sm font-medium">{workspace.t(`ui.ws.spitex.report.template.${template}`)}</span>
								<span class="text-muted-foreground block text-xs">
									{workspace.t(`ui.ws.spitex.report.about.${template}`)}
								</span>
							</span>
						</button>
					{/each}
				</div>
			</fieldset>

			<fieldset class="space-y-2">
				<legend class="mb-1 text-sm font-medium">{workspace.t('ui.ws.spitex.report.span_label')}</legend>
				<div class="flex flex-wrap items-center gap-2">
					<div
						class="bg-muted inline-flex rounded-lg p-0.5"
						role="group"
						aria-label={workspace.t('ui.ws.spitex.report.span_label')}
					>
						{#each reportSpans as span (span)}
							<Button
								variant="ghost"
								size="sm"
								class="aria-pressed:bg-background aria-pressed:shadow-xs"
								aria-pressed={model.span === span}
								onclick={() => (model.span = span)}
							>
								{workspace.t(`ui.ws.spitex.report.span.${span}`)}
							</Button>
						{/each}
					</div>
					<div class="flex items-center gap-1">
						<Button
							variant="ghost"
							size="icon-sm"
							onclick={() => model.move(-1)}
							aria-label={workspace.t('ui.ws.calendar.previous')}
						>
							<ChevronLeft class="size-4" />
						</Button>
						<span class="min-w-40 text-center text-sm tabular-nums" aria-live="polite">{model.period}</span>
						<Button
							variant="ghost"
							size="icon-sm"
							onclick={() => model.move(1)}
							aria-label={workspace.t('ui.ws.calendar.next')}
						>
							<ChevronRight class="size-4" />
						</Button>
					</div>
				</div>
			</fieldset>

			{#if !own}
				<fieldset class="min-w-0 space-y-1.5">
					<legend class="w-full text-sm font-medium">
						<span class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
							{workspace.t('ui.ws.spitex.report.people_label')}
							{#if !model.everyone}
								<span class="text-muted-foreground text-xs font-normal tabular-nums" aria-live="polite">
									{workspace.t('ui.ws.spitex.report.selected', { count: model.chosen.length, total: people.length })}
								</span>
							{/if}
						</span>
					</legend>
					<label class="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
						<Checkbox checked={model.everyone} onCheckedChange={(checked) => (model.everyone = checked === true)} />
						{workspace.t('ui.ws.spitex.report.everyone')}
					</label>
					{#if !model.everyone}
						<ul class="grid max-h-52 grid-cols-1 gap-1 overflow-y-auto rounded-lg border p-1.5 sm:grid-cols-2">
							{#each people as person (person.id)}
								<li>
									<label
										class="hover:bg-muted/60 has-[[data-state=checked]]:bg-muted flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm pointer-coarse:min-h-11"
									>
										<Checkbox
											checked={model.chosen.includes(person.id)}
											onCheckedChange={() => model.toggle(person.id)}
										/>
										<span class="min-w-0 [overflow-wrap:anywhere]">
											{labels.get(person.id)}
											{#if labels.get(person.id) !== person.name.trim() && person.email}
												<span class="text-muted-foreground block text-xs">{person.email}</span>
											{/if}
										</span>
									</label>
								</li>
							{/each}
						</ul>
					{/if}
				</fieldset>
			{/if}

			<Dialog.Footer class="gap-2">
				<Button variant="outline" disabled={!model.ready || model.busy} onclick={() => model.excel()}>
					<Sheet class="size-4" />{workspace.t('ui.ws.spitex.report.excel')}
				</Button>
				<Button disabled={!model.ready || model.busy} onclick={() => model.pdf()}>
					<FileText class="size-4" />{workspace.t('ui.ws.spitex.report.pdf')}
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
