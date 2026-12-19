<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Eye from '@lucide/svelte/icons/eye';
	import CalendarCog from '@lucide/svelte/icons/calendar-cog';
	import LocateFixed from '@lucide/svelte/icons/locate-fixed';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import Maximize from '@lucide/svelte/icons/maximize-2';
	import { densities, maxZoom, type Density } from '#lib/features/calendar/zoom.svelte';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import { addDays, isoWeek, startOfWeek, today } from '@clinks/domain/dates';
	import type { CalendarPeriod } from '#lib/features/calendar/calendar-period.svelte';
	import type { AxisSetting } from '#lib/features/calendar/axis.svelte';
	import AxisToggle from './AxisToggle.svelte';
	import DateJump from './DateJump.svelte';
	import PeriodNav from './PeriodNav.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** What a page adds to the shared toolbar; everything optional. */
	interface ToolbarOptions {
		axis?: AxisSetting;
		/** Day view: the title names the week and month only, for a page that picks the day beside it. */
		compactDayTitle?: boolean;
		/** Follows the title, e.g. the release of a week. */
		status?: Snippet;
		/** The time grid's zoom, for «⋯» on phones (wide screens show the page's own control). */
		zoom?: { value: number; onstep: (direction: 1 | -1 | 0) => void };
		/** The grid's density instead of the zoom steps, for «⋯» on phones (wide screens show it beside the period). */
		density?: { value: Density; onchange: (density: Density) => void };
		/** `always`: wide screens get «⋯» too, in place of the weekday menu, for a page with many tools. */
		more?: 'phone' | 'always';
	}

	/**
	 * The toolbar every calendar view shares: «Heute», back and forth, the small calendar to jump, the period as a
	 * title, the weekdays to leave out and, for time grids, the axis. On phones one row: the period switcher with big
	 * targets, «Heute» when another period shows, the `actions` and «⋯» with the rest (the weekdays, the zoom and the
	 * page's `menu` items), so the screen belongs to the calendar. `actions` sit at the end (filters, view tabs).
	 */
	let {
		period,
		options = {},
		actions,
		menu,
	}: {
		period: CalendarPeriod;
		options?: ToolbarOptions;
		actions?: Snippet;
		/** Further items for «⋯» on phones (`DropdownMenu.Item`s), e.g. what the page header holds on wide screens. */
		menu?: Snippet;
	} = $props();
	const { axis, compactDayTitle = false, status, zoom, density, more = 'phone' } = $derived(options);
	const hasMore = $derived(!!menu || !!zoom || !!density || period.weekdaysHideable);
	const densityLabels = {
		compact: 'ui.ws.calendar.density_compact',
		standard: 'ui.ws.calendar.density_standard',
		comfort: 'ui.ws.calendar.density_comfort',
	} as const satisfies Record<Density, string>;
	const workspace = useWorkspace();
	const wide = new MediaQuery('min-width: 48rem');
	const format = (day: string, options: Intl.DateTimeFormatOptions) => workspace.i18n.format(day, options);

	const title = $derived.by(() => {
		const [from, to] = period.range;
		if (period.unit === 'month') return format(period.anchor, { month: 'long', year: 'numeric' });
		if (period.unit === 'week')
			return `${workspace.t('ui.ws.spitex.release.week', { week: isoWeek(from) })} · ${format(from, { day: 'numeric', month: 'short' })} – ${format(to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
		return format(period.anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
	});

	/** Short enough for one line on a phone. */
	const shortTitle = $derived(
		period.unit === 'month'
			? format(period.anchor, { month: 'long', year: 'numeric' })
			: period.unit === 'week'
				? `${format(period.anchor, { month: 'short', year: 'numeric' })} · ${workspace.t('ui.ws.spitex.release.week', { week: isoWeek(period.anchor) })}`
				: format(period.anchor, { weekday: 'short', day: 'numeric', month: 'short' }),
	);

	/** Monday … Sunday of any week, for the weekday names. */
	const weekdays = $derived(
		Array.from({ length: 7 }, (_, index) => ({
			weekday: index + 1,
			name: format(addDays(startOfWeek(today()), index), { weekday: 'long' }),
			short: format(addDays(startOfWeek(today()), index), { weekday: 'short' }),
		})),
	);
	const hiddenNames = $derived(
		weekdays
			.filter((day) => period.hiddenWeekdays.includes(day.weekday))
			.map((day) => day.short)
			.join(', '),
	);
</script>

{#snippet showHidden(extra = '')}
	{#if period.hiddenWeekdays.length > 0}
		<Button
			variant="ghost"
			size="sm"
			class="text-muted-foreground {extra}"
			title={workspace.t('ui.ws.calendar.show_days')}
			onclick={() => period.showAllWeekdays()}
		>
			<Eye class="size-4" />{workspace.t('ui.ws.calendar.hidden_days', { days: hiddenNames })}
		</Button>
	{/if}
{/snippet}

{#snippet weekdayMenu()}
	{#if period.weekdaysHideable}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}<Button
						{...props}
						variant="ghost"
						size="icon-sm"
						aria-label={workspace.t('ui.ws.calendar.weekdays')}
						title={workspace.t('ui.ws.calendar.weekdays')}
					>
						<CalendarCog class="size-4" />
					</Button>{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-52">
				<DropdownMenu.Label>{workspace.t('ui.ws.calendar.weekdays')}</DropdownMenu.Label>
				{#each weekdays as day (day.weekday)}
					<DropdownMenu.CheckboxItem
						checked={!period.hiddenWeekdays.includes(day.weekday)}
						disabled={!period.hiddenWeekdays.includes(day.weekday) && period.hiddenWeekdays.length >= 6}
						onCheckedChange={() => period.toggleWeekday(day.weekday)}
						closeOnSelect={false}
					>
						{day.name}
					</DropdownMenu.CheckboxItem>
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
{/snippet}

{#snippet moreMenu(size: string)}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}<Button
					{...props}
					variant="ghost"
					size="icon"
					class="{size} shrink-0"
					aria-label={workspace.t('ui.ws.calendar.more_options')}
				>
					<Ellipsis class="size-5" />
				</Button>{/snippet}
		</DropdownMenu.Trigger>
		<!-- Finger-sized items on phones. -->
		<DropdownMenu.Content
			align="end"
			class="w-60 max-md:**:data-[slot=dropdown-menu-checkbox-item]:min-h-11 max-md:**:data-[slot=dropdown-menu-item]:min-h-11 max-md:**:data-[slot=dropdown-menu-radio-item]:min-h-11"
		>
			{@render menu?.()}
			{#if density}
				{#if menu}<DropdownMenu.Separator />{/if}
				<DropdownMenu.Label>{workspace.t('ui.ws.calendar.density')}</DropdownMenu.Label>
				<DropdownMenu.RadioGroup value={density.value} onValueChange={(next) => density.onchange(next as Density)}>
					{#each densities as option (option)}
						<DropdownMenu.RadioItem value={option} closeOnSelect={false}>
							{workspace.t(densityLabels[option])}
						</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
			{:else if zoom}
				{#if menu}<DropdownMenu.Separator />{/if}
				<DropdownMenu.Label>{workspace.t('ui.ws.calendar.zoom')}</DropdownMenu.Label>
				<DropdownMenu.Item disabled={zoom.value >= maxZoom} closeOnSelect={false} onclick={() => zoom.onstep(1)}>
					<ZoomIn class="size-4" />{workspace.t('ui.ws.calendar.zoom_in_short')}
				</DropdownMenu.Item>
				<DropdownMenu.Item disabled={zoom.value <= 1} closeOnSelect={false} onclick={() => zoom.onstep(-1)}>
					<ZoomOut class="size-4" />{workspace.t('ui.ws.calendar.zoom_out_short')}
				</DropdownMenu.Item>
				<DropdownMenu.Item onclick={() => zoom.onstep(0)}>
					<Maximize class="size-4" />{workspace.t('ui.ws.calendar.zoom_fit')}
				</DropdownMenu.Item>
			{/if}
			{#if period.weekdaysHideable}
				{#if menu || zoom || density}<DropdownMenu.Separator />{/if}
				<DropdownMenu.Label>{workspace.t('ui.ws.calendar.weekdays')}</DropdownMenu.Label>
				{#each weekdays as day (day.weekday)}
					<DropdownMenu.CheckboxItem
						checked={!period.hiddenWeekdays.includes(day.weekday)}
						disabled={!period.hiddenWeekdays.includes(day.weekday) && period.hiddenWeekdays.length >= 6}
						onCheckedChange={() => period.toggleWeekday(day.weekday)}
						closeOnSelect={false}
					>
						{day.name}
					</DropdownMenu.CheckboxItem>
				{/each}
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

<!-- Unmount the inactive toolbar. Its date picker is portalled and would outlive a hidden trigger at zoom. -->
{#if !wide.current}
	<!-- Phones: one row, the period to tap in the middle; hidden days and a status below only when there are any. -->
	<div class="mb-3 space-y-2 print:hidden">
		<div class="flex items-center gap-1">
			<div class="min-w-0 flex-1">
				<PeriodNav
					value={period.anchor}
					label={shortTitle}
					units={[...period.jumps]}
					initial={period.unit}
					onstep={(direction) => period.go(direction)}
					onpick={(unit, date) => period.pick(unit, date)}
				/>
			</div>
			{#if !period.showsToday}
				<Button
					variant="ghost"
					size="icon"
					class="size-11 shrink-0"
					aria-label={workspace.t('ui.ws.calendar.today')}
					title={workspace.t('ui.ws.calendar.today')}
					onclick={() => period.go(0)}
				>
					<LocateFixed class="size-5" />
				</Button>
			{/if}
			{@render actions?.()}
			{#if hasMore}{@render moreMenu('size-11')}{/if}
		</div>
		{#if status || period.hiddenWeekdays.length > 0}
			<div class="flex flex-wrap items-center gap-2">
				{@render status?.()}
				<div class="ms-auto">{@render showHidden()}</div>
			</div>
		{/if}
	</div>
{:else}
	<!-- Wide screens, as in the design: «Heute», the arrows as one group and the period; filters on the right. -->
	<div class="mb-2 flex flex-wrap items-center gap-2 print:hidden">
		<Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" onclick={() => period.go(0)}>
			{workspace.t('ui.ws.calendar.today')}
		</Button>
		<div class="bg-card flex rounded-md border">
			<Button
				variant="ghost"
				size="icon-sm"
				class="size-7 rounded-e-none"
				onclick={() => period.go(-1)}
				aria-label={workspace.t('ui.ws.calendar.previous')}
			>
				<ChevronLeft class="size-4" />
			</Button>
			<Button
				variant="ghost"
				size="icon-sm"
				class="size-7 rounded-s-none border-s"
				onclick={() => period.go(1)}
				aria-label={workspace.t('ui.ws.calendar.next')}
			>
				<ChevronRight class="size-4" />
			</Button>
		</div>
		<DateJump
			value={period.anchor}
			units={[...period.jumps]}
			initial={period.unit}
			onpick={(unit, date) => period.pick(unit, date)}
		/>
		<h2 class="min-w-0 text-sm font-semibold capitalize" aria-live="polite" aria-label={title} {title}>
			{#if compactDayTitle && period.unit === 'day'}
				<!-- The week and month; the day itself is picked beside it (the screen reader hears the whole date). -->
				{workspace.t('ui.ws.spitex.release.week', { week: isoWeek(period.anchor) })} · {format(period.anchor, {
					month: 'short',
					year: 'numeric',
				})}
			{:else}
				{title}
			{/if}
		</h2>
		{#snippet tools()}
			{@render showHidden()}
			{#if more === 'phone'}{@render weekdayMenu()}{/if}
			{@render actions?.()}
			{#if axis}<AxisToggle axis={axis.value} onchange={(next) => axis.set(next)} />{/if}
			{#if more === 'always' && hasMore}{@render moreMenu('size-8')}{/if}
		{/snippet}
		{#if status}
			<!-- If the week and its controls no longer fit beside the date, move them to the next line together. -->
			<div class="flex min-w-0 flex-auto flex-wrap items-center gap-2">
				{@render status()}
				<div class="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2">{@render tools()}</div>
			</div>
		{:else}
			<div class="flex-1"></div>
			{@render tools()}
		{/if}
	</div>
{/if}
