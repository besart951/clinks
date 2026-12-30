<!--
	A person's workload on a day, «80 % · 33:36 h». With the right to change it, a pen opens an editor (a popover, a
	bottom sheet on a phone) for the percent or the weekly hours, which follow each other, and the day the new value
	applies from; the days before keep the old one, and the earlier values are listed below. Without the right it is
	text, with a lock that says why; hidden, it is not there at all.
-->
<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import Pencil from '@lucide/svelte/icons/pencil';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import type { FieldAccess } from '@clinks/domain/field-mode';
	import type { CalendarDate } from '@clinks/domain/records';
	import { weeklyMinutesOf, workloadPercent } from '@clinks/domain/work-time';
	import FormField from '#lib/components/common/FormField.svelte';
	import ReadonlyValue from '#lib/components/common/ReadonlyValue.svelte';
	import type { TargetTime } from '#lib/features/time/target-times.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		target,
		access,
		onsave,
	}: {
		target: TargetTime;
		access: FieldAccess;
		onsave: (minutes: number, validFrom: CalendarDate) => Promise<unknown>;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const wide = new MediaQuery('min-width: 640px');
	let open = $state(false);
	let percent = $state('');
	let hours = $state('');
	let validFrom = $state<CalendarDate>('');
	let problem = $state('');
	let busy = $state(false);

	const valueOf = (minutes: number) =>
		workspace.t('ui.ws.target.value', { percent: workloadPercent(minutes), hours: formatMinutes(minutes) });
	const shown = $derived(valueOf(target.minutes));

	function start(next: boolean) {
		if (next) {
			percent = String(workloadPercent(target.minutes));
			hours = formatMinutes(target.minutes);
			// From the day the value is shown for: this week in the team view, today elsewhere.
			validFrom = target.on;
			problem = '';
		}
		open = next;
	}

	/** «33:36», «33.6» or «33,6» hours as minutes; `null` for anything else. */
	function minutesOf(text: string): number | null {
		const value = text.trim();
		const clock = /^(\d{1,2}):([0-5]\d)$/u.exec(value);
		if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
		return /^\d{1,2}([.,]\d{1,2})?$/u.test(value) ? Math.round(Number(value.replace(',', '.')) * 60) : null;
	}

	function fromPercent() {
		const value = Number(percent);
		if (Number.isFinite(value) && value > 0) hours = formatMinutes(weeklyMinutesOf(value));
	}

	function fromHours() {
		const minutes = minutesOf(hours);
		if (minutes !== null) percent = String(workloadPercent(minutes));
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		const minutes = minutesOf(hours);
		if (minutes === null || minutes <= 0 || minutes > 60 * 60) {
			problem = workspace.t('ui.ws.target.invalid');
			return;
		}
		if (!validFrom) return;
		busy = true;
		const saved = await onsave(minutes, validFrom);
		busy = false;
		if (saved !== null) open = false;
	}
</script>

{#snippet trigger(props: Record<string, unknown>)}
	<button
		{...props}
		type="button"
		class="hover:bg-field group/target inline-flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 text-start tabular-nums max-md:min-h-11"
		aria-label={workspace.t('ui.ws.target.edit', { name: target.name, value: shown })}
	>
		<span class="truncate">{shown}</span>
		<Pencil
			class="text-muted-foreground size-3 shrink-0 opacity-0 group-hover/target:opacity-100 group-focus-visible/target:opacity-100 pointer-coarse:opacity-100"
			aria-hidden="true"
		/>
	</button>
{/snippet}

{#snippet editor()}
	<form class="grid gap-3" onsubmit={save} novalidate>
		<div class="grid grid-cols-2 gap-3">
			<FormField id="{uid}-percent" label={workspace.t('ui.ws.target.percent')}>
				<Input
					id="{uid}-percent"
					inputmode="numeric"
					autocomplete="off"
					class="text-right tabular-nums"
					bind:value={percent}
					oninput={fromPercent}
				/>
			</FormField>
			<FormField id="{uid}-hours" label={workspace.t('ui.ws.target.hours')} feedback={{ error: problem || undefined }}>
				<Input
					id="{uid}-hours"
					inputmode="decimal"
					autocomplete="off"
					class="text-right tabular-nums"
					bind:value={hours}
					aria-invalid={!!problem}
					aria-describedby={problem ? `${uid}-hours-error` : undefined}
					oninput={() => {
						problem = '';
						fromHours();
					}}
				/>
			</FormField>
		</div>
		<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.target.full_time')}</p>
		<FormField id="{uid}-from" label={workspace.t('ui.ws.target.valid_from')}>
			<Input id="{uid}-from" type="date" required bind:value={validFrom} />
		</FormField>
		{#if target.history.length > 0}
			<section class="grid gap-1" aria-labelledby="{uid}-history">
				<h3 id="{uid}-history" class="text-muted-foreground text-xs font-medium">
					{workspace.t('ui.ws.target.history')}
				</h3>
				<ul class="grid gap-0.5 text-xs tabular-nums">
					{#each target.history.slice(0, 4) as entry (entry.id)}
						<li class="flex justify-between gap-3">
							<span class="text-muted-foreground">
								{workspace.t('ui.ws.target.from_date', { date: workspace.i18n.date(entry.validFrom) })}
							</span>
							<span>{valueOf(entry.weeklyTargetMinutes)}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		<div class="flex justify-end gap-2">
			<Button type="button" variant="ghost" size="sm" onclick={() => (open = false)}>
				{workspace.t('ui.ws.cancel')}
			</Button>
			<Button type="submit" size="sm" disabled={busy}>{workspace.t('ui.save')}</Button>
		</div>
	</form>
{/snippet}

{#if access.mode === 'readonly'}
	<ReadonlyValue value={shown} reason={access.reason} />
{:else if access.mode === 'edit'}
	{#if wide.current}
		<Popover.Root bind:open={() => open, (next) => start(next)}>
			<Popover.Trigger>{#snippet child({ props })}{@render trigger(props)}{/snippet}</Popover.Trigger>
			<Popover.Content
				align="start"
				class="w-72 p-4"
				aria-label={workspace.t('ui.ws.target.title', { name: target.name })}
			>
				<p class="mb-3 text-sm font-medium">{workspace.t('ui.ws.target.title', { name: target.name })}</p>
				{@render editor()}
			</Popover.Content>
		</Popover.Root>
	{:else}
		<Sheet.Root bind:open={() => open, (next) => start(next)}>
			<Sheet.Trigger>{#snippet child({ props })}{@render trigger(props)}{/snippet}</Sheet.Trigger>
			<Sheet.Content side="bottom" class="rounded-t-xl pb-[max(1rem,env(safe-area-inset-bottom))]">
				<Sheet.Header>
					<Sheet.Title>{workspace.t('ui.ws.target.title', { name: target.name })}</Sheet.Title>
				</Sheet.Header>
				<div class="px-4">{@render editor()}</div>
			</Sheet.Content>
		</Sheet.Root>
	{/if}
{/if}
