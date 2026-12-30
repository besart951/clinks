<script lang="ts">
	import { untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import Plus from '@lucide/svelte/icons/plus';
	import Choice from '../common/Choice.svelte';
	import ToggleChoice from '../common/ToggleChoice.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Vacations, balances, views } from '#lib/features/time/vacations.svelte';
	import type { TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import type { TimeAccounts } from '#lib/features/time/time-accounts.svelte';
	import VacationCalendar from './VacationCalendar.svelte';
	import VacationSheet from './VacationSheet.svelte';

	let { model, accounts }: { model: TimeTracking; accounts: TimeAccounts } = $props();
	const workspace = useWorkspace();
	const plan = untrack(() => new Vacations(workspace, model, accounts));
	const label = plan.label;
	const uid = $props.id();
	const title = $derived(
		plan.view === 'month' ? workspace.i18n.format(plan.month, { month: 'long', year: 'numeric' }) : String(plan.year),
	);
</script>

<div class="@container grid min-w-0 grid-cols-1 gap-5">
	<header class="flex flex-wrap items-center gap-2">
		<h2 class="me-auto text-base font-semibold">{label('plan')}</h2>
		{#if plan.canApprove}
			<Button
				variant="outline"
				size="sm"
				disabled={!plan.rows.length}
				class="max-md:min-h-11"
				onclick={() => workspace.run(() => plan.export())}
			>
				<Download />{label('excel')}
			</Button>
		{/if}
		<Button
			size="sm"
			disabled={!plan.rows.length}
			class="max-md:h-auto max-md:min-h-11 max-md:w-full max-md:text-sm max-md:whitespace-normal"
			onclick={() => plan.open(plan.rows[0].id, true)}
		>
			<Plus />{label(plan.canApprove ? 'new' : 'request')}
		</Button>
	</header>
	<div class="flex flex-wrap items-center gap-3">
		<div class="flex items-center gap-1">
			<Button
				size="icon-sm"
				variant="ghost"
				class="max-md:size-11"
				aria-label={label('prev')}
				onclick={() => plan.move(-1)}
			>
				<ChevronLeft />
			</Button>
			<strong class="min-w-14 text-center text-sm tabular-nums" aria-live="polite">{title}</strong>
			<Button
				size="icon-sm"
				variant="ghost"
				class="max-md:size-11"
				aria-label={label('next')}
				onclick={() => plan.move(1)}
			>
				<ChevronRight />
			</Button>
		</div>
		<ToggleChoice
			choice={{
				id: uid,
				label: workspace.t('ui.ws.time.view'),
				look: 'segmented',
				quiet: true,
				options: views.map((value) => ({ value, label: label(value) })),
			}}
			value={plan.view}
			onchange={(v) => (plan.view = views.find((x) => x === v) ?? 'overview')}
		/>
		{#if plan.canApprove}
			<div class="ms-auto flex min-w-0 grow basis-56 flex-wrap gap-2">
				<Input
					type="search"
					class="min-w-0 grow basis-44"
					aria-label={label('search')}
					placeholder={label('search')}
					bind:value={plan.search}
				/>
				{#if plan.departmentsAvailable}
					<Choice
						field={{ class: 'max-w-full sm:w-44', label: label('department') }}
						bind:value={plan.department}
						options={[
							{ value: '', label: label('all') },
							...plan.departments.map((value) => ({ value, label: value })),
						]}
					/>
				{/if}
			</div>
		{/if}
	</div>
	{#if plan.openRequests.length}
		<section class="flex flex-wrap items-center gap-2 text-sm">
			<h3 class="font-medium">{label('open')} ({plan.openRequests.length})</h3>
			{#each plan.openRequests as { row, request } (request.id)}
				<button
					class="rounded-lg bg-amber-500/10 px-3 py-2 text-start text-xs hover:underline"
					onclick={() => plan.open(row.id)}
				>
					{row.name} · {plan.period(request)}
				</button>
			{/each}
		</section>
	{/if}
	{#if !plan.rows.length}<p>{label('no_people')}</p>
	{:else if plan.view === 'overview'}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (The table scrolls independently by keyboard.) -->
		<div
			class="hidden max-h-[65vh] overflow-auto rounded-xl border @min-[56rem]:block"
			role="region"
			aria-label={label('overview')}
			tabindex="0"
		>
			<table class="w-full border-separate border-spacing-0 text-end text-sm tabular-nums">
				<thead class="bg-muted sticky top-0 z-10 text-xs">
					<tr>
						<th scope="col" class="bg-muted sticky start-0 p-3 text-start">{label('person')}</th>
						<th scope="col" class="p-3">{label('entry')}</th>
						{#each balances as key (key)}<th scope="col" class="p-3">{label(key)}</th>{/each}
						<th scope="col" class="p-3 text-start">{label('hint')}</th>
					</tr>
				</thead>
				<tbody>
					{#each plan.rows as row (row.id)}
						<tr class="hover:bg-muted/40">
							<th scope="row" class="bg-background sticky start-0 max-w-52 border-t p-3 text-start font-medium">
								<button class="text-primary text-start wrap-anywhere hover:underline" onclick={() => plan.open(row.id)}>
									{row.name}
								</button>
								{#if row.department}<span class="text-muted-foreground block text-xs font-normal">
										{row.department}
									</span>{/if}
							</th>
							<td class="border-t p-3">
								{row.account?.employedFrom ? workspace.i18n.date(row.account.employedFrom) : '—'}
							</td>
							{#each balances as key (key)}<td
									class={[
										'border-t p-3',
										key === 'left' && 'font-semibold',
										key === 'left' && row.left < 0 && 'text-destructive',
									]}
								>
									{workspace.i18n.number(row[key])}
								</td>{/each}
							<td class="text-muted-foreground max-w-44 border-t p-3 text-start text-xs">{row.hints.join(' · ')}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="grid gap-3 @min-[56rem]:hidden">
			{#each plan.rows as row (row.id)}
				<button
					class="mobile-panel grid gap-3 rounded-xl border p-4 text-start text-sm hover:bg-muted/30"
					onclick={() => plan.open(row.id)}
				>
					<span class="flex flex-wrap items-baseline justify-between gap-2">
						<strong class="wrap-anywhere">{row.name}</strong>
						<strong class={row.left < 0 ? 'text-destructive' : 'text-primary'}>
							{label('left')} · {workspace.t('ui.ws.time.acc_days', { days: workspace.i18n.number(row.left) })}
						</strong>
					</span>
					<span class="grid grid-cols-2 gap-2 sm:grid-cols-3">
						{#each balances.slice(0, -1) as key (key)}<span>
								<span class="text-muted-foreground block text-xs">{label(key)}</span>{workspace.i18n.number(row[key])}
							</span>{/each}
						<span>
							<span class="text-muted-foreground block text-xs">{label('entry')}</span>{row.account?.employedFrom
								? workspace.i18n.date(row.account.employedFrom)
								: '—'}
						</span>
					</span>
					{#if row.next}<span>{label('next_leave')} · {workspace.i18n.date(row.next)}</span>{/if}
					{#if row.hints.length}<span class="text-muted-foreground text-xs">{row.hints.join(' · ')}</span>{/if}
				</button>
			{/each}
		</div>
	{:else}<VacationCalendar {plan} />{/if}
	<p class="text-muted-foreground text-xs">{label('asof')} {workspace.i18n.date(plan.today)}</p>
</div>
<VacationSheet {plan} />
