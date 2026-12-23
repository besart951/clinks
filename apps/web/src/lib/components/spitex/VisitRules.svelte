<script lang="ts">
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { spitexServices, type Appointment } from '@clinks/domain/appointments';
	import type { VisitNeed } from '@clinks/domain/care';
	import { addDays, isoWeekday, minutesBetween } from '@clinks/domain/dates';
	import { calendarDatesIn } from '@clinks/domain/spitex-release';
	import { visitPreview, type RuleAction } from '@clinks/domain/visit-rules';
	import type { VisitRuleChange } from '@clinks/contracts/visit-rules';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	let {
		context,
		need,
		staff,
		close,
	}: {
		context: { visit: Appointment; assign: boolean; rows: Appointment[] };
		need: VisitNeed;
		staff: Person[];
		close: () => void;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const { visit, assign } = untrack(() => context);
	const zone = workspace.session.tenant?.timeZone ?? 'Europe/Zurich';
	const dayOf = calendarDatesIn(zone);
	const today = dayOf(new Date().toISOString());
	const date = visit.visitOrigin?.date ?? dayOf(visit.start);
	const weekday = isoWeekday(date);
	const clock = new Intl.DateTimeFormat('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: zone,
	});
	const heading = $derived(workspace.t(assign ? 'ui.ws.weekplan.repeat_assign' : 'ui.ws.weekplan.modify'));
	const options = $derived(need.intervalDays ? [1, 2, 3, 4, 5, 6, 7] : need.weekdays);
	let draft = $state({
		from: date < today ? addDays(today, (weekday + 7 - isoWeekday(today)) % 7) : date,
		days: [weekday],
		title: visit.title,
		time: clock.format(new Date(visit.start)),
		minutes: minutesBetween(visit.start, visit.end),
		service: visit.service ?? 'none',
		window: !!visit.arrivalWindow,
		start: visit.arrivalWindow?.from ?? '',
		end: visit.arrivalWindow?.to ?? '',
		user: visit.assigneeId ?? '',
		unit: 'weeks',
		interval: 1,
		until: '',
	});
	let preview = $state.raw<{
		revision: number;
		action: RuleAction;
		items: ReturnType<typeof visitPreview<Appointment>>;
	} | null>(null);
	let selected = $state<string[]>([]);
	let busy = $state(false);
	function person(id: string) {
		return staff.find((p) => p.id === id)?.name ?? workspace.t('ui.ws.weekplan.assigned');
	}
	function toggle(day: number) {
		draft.days = draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day];
	}
	function show(action: RuleAction) {
		const items = visitPreview(context.rows, action, dayOf, today);
		selected = items.filter((item) => !item.review).map(({ row }) => row.id);
		preview = { revision: need.revision, action, items };
	}
	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (assign)
			show({
				kind: 'assign',
				from: draft.from,
				userId: draft.user,
				unit: draft.unit === 'weeks' ? 'weeks' : 'days',
				interval: draft.interval,
				until: draft.until || null,
			});
		else
			show({
				kind: 'edit',
				from: draft.from,
				days: [...draft.days],
				startTime: draft.time,
				title: draft.title.trim(),
				durationMinutes: draft.minutes,
				service: spitexServices.find((s) => s === draft.service) ?? null,
				arrivalWindow: draft.window ? { from: draft.start, to: draft.end } : null,
			});
	}
	async function apply() {
		if (!preview || busy) return;
		const change: VisitRuleChange = {
			revision: preview.revision,
			action: preview.action,
			visits: preview.items.map(({ row }) => ({
				id: row.id,
				revision: row.revision,
				include: selected.includes(row.id),
			})),
		};
		busy = true;
		const result = await workspace.run(() => workspace.capacity.saveRule(need.id, change));
		busy = false;
		if (!result) return;
		if (result.conflicts) toast.warning(workspace.t('ui.ws.weekplan.conflicts', { count: result.conflicts }));
		else toast.success(workspace.t('ui.ws.weekplan.saved', { count: result.changed }));
		close();
	}
</script>

{#if preview}
	{@const action = preview.action}
	<div class="grid min-w-0 gap-3">
		<h3 class="text-base font-semibold" role="status">{workspace.t('ui.ws.weekplan.preview')}</h3>
		{#if action.kind === 'revoke'}
			<p>{workspace.t('ui.ws.weekplan.stop_info')}</p>
		{:else}
			<div class="bg-muted grid gap-1 rounded-lg p-3 [overflow-wrap:anywhere]">
				<strong>{action.kind === 'assign' ? person(action.userId) : action.title}</strong>
				{#if action.kind === 'edit'}
					<span>
						{action.days
							.map((day) => workspace.i18n.format(new Date(2024, 0, day, 12), { weekday: 'short' }))
							.join(', ')}
					</span>
					{#if action.service}<span>{workspace.t(`ui.ws.spitex.service.${action.service}`)}</span>{/if}
					{#if action.arrivalWindow}<span>
							{workspace.t('ui.ws.spitex.window', {
								window: action.arrivalWindow.from + '–' + action.arrivalWindow.to,
							})}
						</span>{/if}
					<span>
						{action.startTime} · {workspace.t('ui.ws.weekplan.minutes', { count: action.durationMinutes })}
					</span>
				{:else}<span>
						{workspace.t(action.unit === 'days' ? 'ui.ws.spitex.every_days' : 'ui.ws.spitex.every_weeks', {
							count: action.interval,
						})}
					</span>{/if}
				<span>
					{workspace.i18n.date(action.from)} – {action.kind === 'assign' && action.until
						? workspace.i18n.date(action.until)
						: workspace.t('ui.ws.weekplan.indefinite')}
				</span>
			</div>
			<p role="status">
				{workspace.t('ui.ws.weekplan.affected', {
					count: selected.length,
					total: preview.items.length,
				})}
			</p>
			{#if preview.items.some((v) => v.review)}<p class="text-muted-foreground text-xs">
					{workspace.t('ui.ws.weekplan.review')}
				</p>{/if}
			<ul class="divide-y">
				{#each preview.items as { row, review } (row.id)}
					{@const when =
						row.durationOnly && !row.assigneeId
							? workspace.i18n.date(dayOf(row.start)) + ' · ' + workspace.t('ui.ws.tour.flex')
							: workspace.i18n.format(new Date(row.start), {
									weekday: 'short',
									day: 'numeric',
									month: 'short',
									hour: '2-digit',
									minute: '2-digit',
								})}
					<li class="flex items-center gap-2 py-2">
						<Checkbox
							id={uid + row.id}
							checked={selected.includes(row.id)}
							onCheckedChange={(v) => (selected = v ? [...selected, row.id] : selected.filter((id) => id !== row.id))}
						/>
						<label for={uid + row.id} class="min-w-0 flex-1 cursor-pointer [overflow-wrap:anywhere]">
							{when} · {row.title}{#if review}
								· {row.assigneeId ? person(row.assigneeId) : workspace.t('ui.ws.weekplan.individual')}{/if}
						</label>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="flex flex-wrap gap-2">
			<Button disabled={busy} onclick={apply}>
				{workspace.t(action.kind === 'revoke' ? 'ui.ws.weekplan.stop' : 'ui.ws.weekplan.apply')}
			</Button>
			<Button variant="ghost" disabled={busy} onclick={() => (preview = null)}>
				{workspace.t('ui.ws.weekplan.back')}
			</Button>
		</div>
	</div>
{:else}
	<form class="grid min-w-0 gap-3" aria-labelledby={uid} onsubmit={submit}>
		<h3 id={uid} class="font-semibold">{heading} · {visit.title}</h3>
		<label class="grid min-w-0 gap-1">
			{workspace.t('ui.ws.spitex.starts_on')}<Input required type="date" min={today} bind:value={draft.from} />
		</label>
		{#if assign}
			{#each need.visitRules?.assignments ?? [] as rule (rule.id)}
				<div class="bg-muted flex flex-wrap items-center justify-between gap-1 rounded-lg p-2">
					<span class="min-w-0 [overflow-wrap:anywhere]">
						{person(rule.userId)} · {workspace.t(
							rule.unit === 'days' ? 'ui.ws.spitex.every_days' : 'ui.ws.spitex.every_weeks',
							{ count: rule.interval },
						)}<br />{workspace.i18n.format(rule.from, {
							weekday: 'short',

							day: 'numeric',
							month: 'long',
							year: 'numeric',
						})} – {rule.until ? workspace.i18n.date(rule.until) : workspace.t('ui.ws.weekplan.indefinite')}
					</span>
					<Button type="button" variant="outline" size="sm" onclick={() => show({ kind: 'revoke', ruleId: rule.id })}>
						{workspace.t('ui.ws.weekplan.stop')}
					</Button>
				</div>
			{/each}
			<div class="grid min-w-0 gap-1">
				<label for={uid + '-person'}>{workspace.t('ui.ws.spitex.assign')}</label>
				<Choice
					id={uid + '-person'}
					bind:value={draft.user}
					placeholder={workspace.t('ui.ws.weekplan.person')}
					options={staff.map((p) => ({ label: p.name, value: p.id }))}
				/>
			</div>
			<div class="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] items-end gap-2">
				<label class="grid min-w-0 gap-1">
					{workspace.t('ui.ws.spitex.interval')}<Input
						type="number"
						required
						min={1}
						max={32767}
						bind:value={draft.interval}
					/>
				</label>
				<Choice
					bind:value={draft.unit}
					label={workspace.t('ui.ws.spitex.unit')}
					options={[
						{ value: 'days', label: workspace.t('ui.ws.spitex.unit_days') },
						{ value: 'weeks', label: workspace.t('ui.ws.spitex.unit_weeks') },
					]}
				/>
			</div>
			{#if draft.from && draft.unit === 'weeks'}<p class="text-muted-foreground text-xs">
					{workspace.i18n.format(draft.from, { weekday: 'long' })} · {workspace.t('ui.ws.spitex.every_weeks', {
						count: draft.interval,
					})}
				</p>{/if}
			<label class="grid min-w-0 gap-1">
				{workspace.t('ui.ws.weekplan.until')}<Input type="date" min={draft.from} bind:value={draft.until} />
			</label>
			<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.weekplan.match')}</p>
		{:else}
			<fieldset class="min-w-0">
				<legend class="mb-1">{workspace.t('ui.ws.spitex.days')}</legend>
				<div class="flex flex-wrap gap-1">
					{#each options as day (day)}
						<Button
							type="button"
							size="sm"
							aria-pressed={draft.days.includes(day)}
							variant={draft.days.includes(day) ? 'default' : 'outline'}
							onclick={() => toggle(day)}
						>
							{workspace.i18n.format(new Date(2024, 0, day, 12), { weekday: 'short' })}
						</Button>
					{/each}
				</div>
			</fieldset>
			<label class="grid min-w-0 gap-1">
				{workspace.t('ui.ws.spitex.activity')}<Input required maxlength={200} bind:value={draft.title} />
			</label>
			<div class="grid min-w-0 gap-1">
				<label for={uid + '-service'}>{workspace.t('ui.ws.calendar.service')}</label>
				<Choice
					id={uid + '-service'}
					bind:value={draft.service}
					options={[
						{ value: 'none', label: workspace.t('ui.ws.weekplan.none') },
						...spitexServices.map((s) => ({ value: s, label: workspace.t(`ui.ws.spitex.service.${s}`) })),
					]}
				/>
			</div>
			<div class="grid min-w-0 grid-cols-2 gap-2">
				<label class="grid min-w-0 gap-1">
					{workspace.t('ui.ws.spitex.time')}<Input required type="time" bind:value={draft.time} />
				</label>
				<label class="grid min-w-0 gap-1">
					{workspace.t('ui.ws.spitex.duration')}<Input
						required
						type="number"
						min={1}
						max={1440}
						bind:value={draft.minutes}
					/>
				</label>
			</div>
			<SwitchRow bind:checked={draft.window} label={workspace.t('ui.ws.weekplan.window')}>
				<div class="grid min-w-0 grid-cols-2 gap-2">
					<label class="grid min-w-0 gap-1">
						{workspace.t('ui.ws.spitex.window_from')}<Input type="time" required bind:value={draft.start} />
					</label>
					<label class="grid min-w-0 gap-1">
						{workspace.t('ui.ws.spitex.window_to')}<Input
							type="time"
							min={draft.start}
							required
							bind:value={draft.end}
						/>
					</label>
				</div>
			</SwitchRow>
		{/if}
		<div class="flex flex-wrap gap-2">
			<Button type="submit" disabled={assign ? !draft.user : !draft.days.length || !draft.title.trim()}>
				{workspace.t('ui.ws.weekplan.preview')}
			</Button>
			<Button type="button" variant="ghost" onclick={close}>{workspace.t('ui.ws.cancel')}</Button>
		</div>
	</form>
{/if}
