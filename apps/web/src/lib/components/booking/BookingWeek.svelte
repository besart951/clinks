<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Clock from '@lucide/svelte/icons/clock';
	import Copy from '@lucide/svelte/icons/copy';
	import Plus from '@lucide/svelte/icons/plus';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import X from '@lucide/svelte/icons/x';
	import { minutesToTime } from '@clinks/domain/dates';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import Choice from '#lib/components/common/Choice.svelte';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	import { WeekDraft, weekdays, type WeekTemplate } from '#lib/features/booking/week-draft.svelte';

	/** One person's bookable week: a row per weekday with its time blocks and where they sit in the day. */
	let {
		model,
	}: { model: Pick<BookingPractice, 'busy' | 'choose' | 'manage' | 'rules' | 'saveRules' | 'selected' | 'staff'> } =
		$props();
	const workspace = useWorkspace();
	const uid = $props.id();
	function startingRules() {
		return model.rules;
	}
	const draft = new WeekDraft(startingRules());

	const templates = {
		split: 'ui.ws.booking.week.template_split',
		full: 'ui.ws.booking.week.template_full',
		clear: 'ui.ws.booking.week.template_clear',
	} as const satisfies Record<WeekTemplate, string>;
	const hoursFormat = $derived(
		new Intl.NumberFormat(workspace.i18n.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
	);
	const ticks = $derived.by(() => {
		const { from, to } = draft.axis;
		const middle = [12 * 60, 18 * 60].filter((minute) => minute > from && minute < to);
		const marks = [from, ...middle, to];
		return marks.map((minute, index) => ({
			minute,
			left: ((minute - from) / (to - from)) * 100,
			label: minutesToTime(minute % 1440),
			// The outer labels stay inside the track; the others centre on their mark.
			shift: index === 0 ? '' : index === marks.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
		}));
	});

	function hours(minutes: number) {
		return hoursFormat.format(minutes / 60);
	}
	function name(day: number) {
		return new Intl.DateTimeFormat(workspace.i18n.locale, { weekday: 'long', timeZone: 'UTC' }).format(
			new Date(Date.UTC(2024, 0, day)),
		);
	}
	function save(event: SubmitEvent) {
		event.preventDefault();
		if (draft.valid) void model.saveRules($state.snapshot(draft.rules));
	}
</script>

<form class="@container grid min-w-0 gap-4" onsubmit={save}>
	<div class="bg-card flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border p-3 shadow-[var(--shadow-sm)]">
		{#if model.manage}
			<div class="flex min-w-0 flex-1 basis-64 items-center gap-3">
				<label for="{uid}-for" class="text-muted-foreground shrink-0 text-xs font-medium">
					{workspace.t('ui.ws.booking.schedule_for')}
				</label>
				<Choice
					field={{ id: `${uid}-for`, class: 'w-full max-w-64' }}
					value={model.selected}
					options={[
						{ value: 'me', label: workspace.t('ui.ws.booking.my_schedule') },
						...model.staff
							.filter((person) => person.userId !== workspace.session.user?.id)
							.map((staff) => ({ value: staff.userId, label: staff.displayName })),
					]}
					onchange={(value) => void model.choose(value)}
				/>
			</div>
		{/if}
		<p class="flex flex-wrap items-center gap-2 text-xs font-medium" aria-live="polite">
			<span class="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5">
				<Clock class="text-primary size-3.5" aria-hidden="true" />
				{workspace.t('ui.ws.booking.week.per_week', { hours: hours(draft.totalMinutes) })}
			</span>
			<span class="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5">
				<span
					class="size-2 rounded-full {draft.activeDays ? 'bg-emerald-500' : 'bg-muted-foreground/50'}"
					aria-hidden="true"
				></span>
				{workspace.t('ui.ws.booking.week.days', { count: draft.activeDays })}
			</span>
		</p>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="outline" size="sm" class="ms-auto pointer-coarse:min-h-11">
						<Sparkles aria-hidden="true" />{workspace.t('ui.ws.booking.week.template')}<ChevronDown
							aria-hidden="true"
						/>
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end">
				{#each Object.entries(templates) as [template, label] (template)}
					<DropdownMenu.Item onclick={() => draft.apply(template as WeekTemplate)}>
						{workspace.t(label)}
					</DropdownMenu.Item>
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>

	<section class="bg-card overflow-hidden rounded-xl border shadow-[var(--shadow-sm)]" aria-labelledby="{uid}-title">
		<header
			class="text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-xs"
		>
			<h2 id="{uid}-title" class="font-medium tracking-wide uppercase">{workspace.t('ui.ws.booking.week.title')}</h2>
			<span class="font-mono">
				{workspace.t('ui.ws.booking.week.axis', {
					from: minutesToTime(draft.axis.from),
					to: minutesToTime(draft.axis.to % 1440),
				})}
			</span>
		</header>
		<div class="divide-y">
			{#each weekdays as weekday (weekday)}
				{@const blocks = draft.blocksOf(weekday)}
				{@const day = name(weekday)}
				<fieldset
					class="grid min-w-0 gap-3 px-4 py-3 @3xl:grid-cols-[13rem_minmax(0,1fr)_auto] @3xl:items-start {blocks.length
						? ''
						: 'bg-muted/20'}"
				>
					<legend class="sr-only">{day}</legend>
					<div class="flex min-h-9 items-center gap-3">
						<Switch
							id="{uid}-{weekday}-on"
							checked={blocks.length > 0}
							aria-label={workspace.t('ui.ws.booking.week.available', { day })}
							onCheckedChange={(on) => draft.setActive(weekday, on)}
						/>
						<span
							class="w-24 truncate text-sm font-medium {blocks.length ? '' : 'text-muted-foreground'}"
							aria-hidden="true"
						>
							{day}
						</span>
						<span class="text-muted-foreground text-xs tabular-nums">
							{blocks.length
								? workspace.t('ui.ws.booking.week.hours', { hours: hours(draft.minutesOf(weekday)) })
								: workspace.t('ui.ws.booking.week.unavailable')}
						</span>
					</div>

					{#if blocks.length}
						<div class="grid min-w-0 gap-2">
							{#each blocks as block (block.key)}
								<div class="flex items-center gap-2">
									<label for="{uid}-{block.key}-from" class="sr-only">{workspace.t('ui.ws.booking.from')}</label>
									<Input
										id="{uid}-{block.key}-from"
										required
										type="time"
										class="w-32 tabular-nums"
										bind:value={block.start}
									/>
									<span class="text-muted-foreground" aria-hidden="true">–</span>
									<label for="{uid}-{block.key}-until" class="sr-only">{workspace.t('ui.ws.booking.until')}</label>
									<Input
										id="{uid}-{block.key}-until"
										required
										type="time"
										class="w-32 tabular-nums"
										bind:value={block.end}
									/>
									<Button
										variant="ghost"
										size="icon"
										class="text-muted-foreground size-9 shrink-0 pointer-coarse:size-11"
										aria-label={workspace.t('ui.ws.booking.remove_block')}
										onclick={() => draft.remove(block.key)}
									>
										<X class="size-4" aria-hidden="true" />
									</Button>
								</div>
							{/each}
							<div class="relative mt-1 mb-4 h-1.5 max-w-md rounded-full bg-muted" aria-hidden="true">
								{#each blocks as block (block.key)}
									{@const place = draft.placement(block.key)}
									{#if place}<span
											class="bg-primary/70 absolute inset-y-0 rounded-full"
											style:left="{place.left}%"
											style:width="{place.width}%"
										></span>{/if}
								{/each}
								{#each ticks as tick (tick.minute)}
									<span
										class="text-muted-foreground absolute top-2.5 font-mono text-[10px] {tick.shift}"
										style:left="{tick.left}%"
									>
										{tick.label}
									</span>
								{/each}
							</div>
						</div>
						<div class="flex flex-wrap gap-2 @3xl:justify-end">
							<Button
								variant="outline"
								size="sm"
								class="pointer-coarse:min-h-11"
								aria-label={workspace.t('ui.ws.booking.add_block')}
								onclick={() => draft.add(weekday)}
							>
								<Plus aria-hidden="true" />{workspace.t('ui.ws.booking.week.block')}
							</Button>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger>
									{#snippet child({ props })}
										<Button
											{...props}
											variant="outline"
											size="sm"
											class="pointer-coarse:min-h-11"
											aria-label={workspace.t('ui.ws.booking.week.copy_day', { day })}
										>
											<Copy aria-hidden="true" />{workspace.t('ui.ws.booking.week.copy')}
										</Button>
									{/snippet}
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="end">
									<DropdownMenu.Item onclick={() => draft.copyToWorkdays(weekday)}>
										{workspace.t('ui.ws.booking.copy_weekdays')}
									</DropdownMenu.Item>
									<DropdownMenu.Item onclick={() => draft.copyToAll(weekday)}>
										{workspace.t('ui.ws.booking.week.copy_all')}
									</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						</div>
					{:else}
						<div class="bg-muted/60 hidden h-1.5 max-w-md self-center rounded-full @3xl:block" aria-hidden="true"></div>
					{/if}
				</fieldset>
			{/each}
		</div>
	</section>

	{#if !draft.valid}<p role="alert" class="text-destructive text-sm">{workspace.t('ui.ws.booking.overlap')}</p>{/if}
	<Button type="submit" class="min-h-11 justify-self-start" disabled={!draft.valid || model.busy}>
		{workspace.t('ui.ws.booking.save')}
	</Button>
</form>
