<script lang="ts">
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import History from '@lucide/svelte/icons/history';
	import Bell from '@lucide/svelte/icons/bell';

	import { headingOf, isPendingAppointment } from '#lib/features/calendar/appointment-heading';
	import { taskBoardPath } from '#lib/features/calendar/calendar-views';
	import { onMount } from 'svelte';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Clock from '@lucide/svelte/icons/clock';
	import Plus from '@lucide/svelte/icons/plus';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import Flag from '@lucide/svelte/icons/flag';
	import House from '@lucide/svelte/icons/house';
	import Banknote from '@lucide/svelte/icons/banknote';
	import SquareKanban from '@lucide/svelte/icons/square-kanban';
	import Mail from '@lucide/svelte/icons/mail';
	import Wallet from '@lucide/svelte/icons/wallet';
	import Circle from '@lucide/svelte/icons/circle';
	import X from '@lucide/svelte/icons/x';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Progress } from '@clinks/ui/components/ui/progress';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ActivityFeed, { type Actor } from '#lib/components/common/ActivityFeed.svelte';
	import StatGroup from '#lib/components/common/StatGroup.svelte';
	import StatTile from '#lib/components/common/StatTile.svelte';
	import SideCard from '@clinks/ui/kit/SideCard.svelte';
	import { minutesBetween } from '@clinks/domain/dates';
	import { DashboardModel, groupHints, type DashboardHint } from '#lib/features/dashboard/dashboard.svelte';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { today } from '@clinks/domain/dates';
	import { href } from '#lib/navigation';
	import { useQuickCreate } from '#lib/features/shell/quick-create.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const quick = useQuickCreate();
	const session = workspace.session;
	const model = new DashboardModel(workspace);
	const agendaPath = $derived(model.agendaPath);
	let actors = $state(new Map<string, Actor>());

	const hintIcons = { invoice: ReceiptText, task: Flag, visit: House, billing: Banknote };
	const hintGroupLabels = {
		invoice: 'ui.ws.dashboard.group_invoice',
		task: 'ui.ws.dashboard.group_task',
		visit: 'ui.ws.dashboard.group_visit',
		billing: 'ui.ws.dashboard.group_billing',
	} satisfies Record<DashboardHint['kind'], ProductTranslationKey>;
	const hintTone = {
		invoice: 'text-destructive',
		task: 'text-[var(--warning)]',
		visit: 'text-[var(--warning)]',
		billing: 'text-muted-foreground',
	};
	const kindColor = {
		physio: 'var(--label-blue)',
		spitex: 'var(--label-green)',
		meeting: 'var(--label-purple)',
		other: 'var(--label-gray)',
	};
	const statusColor = {
		planned: 'var(--input)',
		confirmed: 'var(--label-blue)',
		done: 'var(--success)',
		cancelled: 'var(--muted-foreground)',
	};

	onMount(() => {
		void workspace.api.people().then((people) => (actors = new Map(people.map((person) => [person.id, person]))));
		return model.resource.connect();
	});
</script>

<svelte:head><title>{workspace.t('ui.ws.nav.dashboard')} · CLinks</title></svelte:head>

<!-- The start page's head follows every page's: one calm line, the date quietly below the greeting. -->
<header class="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
	<div class="min-w-0 flex-1">
		<h1 class="text-xl leading-8 font-semibold tracking-tight wrap-anywhere">
			{workspace.t(model.greeting(), { name: session.user?.firstName ?? '' })}
		</h1>
		<p class="text-muted-foreground text-[13px]">
			{workspace.i18n.format(today(), { weekday: 'long', day: 'numeric', month: 'long' })}
		</p>
	</div>
	{#if session.hasModule('calendar') && session.can('calendar.write')}
		<Button class="max-[24rem]:size-11 max-[24rem]:p-0" onclick={() => quick.appointment()}>
			<Plus class="size-4" /><span class="max-[24rem]:sr-only">{workspace.t('ui.ws.command.new_appointment')}</span>
		</Button>
	{/if}
</header>

<AsyncView resource={model.resource} skeleton="cards">
	{#snippet children(data)}
		{@const doneSteps = data.setup.filter((step) => step.done).length}
		{@const now = new Date().toISOString()}
		{@const next = data.appointmentsToday.find((row) => row.start > now && isPendingAppointment(row))}
		{#if !model.setupDismissed && doneSteps < data.setup.length && session.can('settings.manage')}
			{@const remaining = data.setup.filter((step) => !step.done)}
			<Card.Root class="mb-4 gap-3">
				<Card.Header>
					<Card.Title>
						<h2 class="flex items-center gap-2 text-sm font-semibold">
							<ListChecks class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.setup.title')}
						</h2>
					</Card.Title>
					{#if remaining.length > 1}<Card.Description>
							{workspace.t('ui.ws.setup.progress', { done: doneSteps, total: data.setup.length })}
						</Card.Description>{/if}
					<Card.Action>
						<Button
							variant="ghost"
							size="icon-sm"
							onclick={() => model.dismissSetup()}
							aria-label={workspace.t('ui.ws.banner.hide')}
						>
							<X class="size-4" />
						</Button>
					</Card.Action>
				</Card.Header>
				<Card.Content class={remaining.length === 1 ? 'flex flex-wrap items-center gap-x-5 gap-y-2' : 'space-y-4'}>
					{#if remaining.length > 1}
						<Progress
							value={(doneSteps / data.setup.length) * 100}
							aria-label={workspace.t('ui.ws.setup.title')}
						/>{/if}
					<!-- What is left to do; the steps already done fold away. -->
					<ul class={remaining.length === 1 ? 'min-w-0' : 'grid gap-2 sm:grid-cols-2 lg:grid-cols-3'}>
						{#each remaining as step (step.key)}
							<li>
								<a
									href={href(step.path)}
									class="hover:bg-muted flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
								>
									<Circle class="size-4" />{workspace.t(`ui.ws.setup.${step.key}`)}
								</a>
							</li>
						{/each}
					</ul>
					{#if doneSteps > 0}
						<details class="text-sm">
							<summary class="text-muted-foreground cursor-pointer text-xs">
								{remaining.length === 1
									? workspace.t('ui.ws.setup.progress', { done: doneSteps, total: data.setup.length })
									: workspace.t('ui.ws.setup.done_steps', { count: doneSteps })}
							</summary>
							<ul
								class="text-muted-foreground mt-2 grid list-disc gap-x-5 gap-y-1 ps-5 text-xs sm:grid-cols-2 lg:grid-cols-3"
							>
								{#each data.setup.filter((step) => step.done) as step (step.key)}
									<li class="py-1">{workspace.t(`ui.ws.setup.${step.key}`)}</li>
								{/each}
							</ul>
						</details>
					{/if}
				</Card.Content>
			</Card.Root>
		{/if}

		<StatGroup label={workspace.t('ui.ws.dashboard.key_figures')}>
			{#if agendaPath && data.appointmentsToday.length > 0}
				<StatTile
					href={agendaPath}
					stat={{
						icon: CalendarDays,
						label: workspace.t('ui.ws.dashboard.appointments_today'),
						value: String(data.appointmentsToday.filter((row) => row.status === 'done').length),
						of: `/${data.appointmentsToday.length}`,
						sub: workspace.t('ui.ws.dashboard.done_so_far'),
					}}
				/>
				<StatTile
					href={agendaPath}
					stat={{
						icon: Clock,
						label: workspace.t('ui.ws.dashboard.up_next'),
						value: next ? workspace.i18n.time(next.start) : '–',
						sub: next
							? headingOf(workspace, next, next.partyId ? data.names.get(next.partyId) : null).name
							: workspace.t('ui.ws.dashboard.day_done'),
					}}
				/>
			{/if}
			{#if session.hasModule('planner') && session.can('planner.read')}
				<StatTile
					href={taskBoardPath}
					stat={{
						icon: SquareKanban,
						label: workspace.t('ui.ws.dashboard.open_tasks'),
						value: String(data.openTaskCount),
						sub: workspace.t('ui.ws.dashboard.mine', { count: data.myTasks.length }),
					}}
				/>
			{:else if session.hasModule('mail') && session.can('mail.read')}
				<StatTile
					href="/mail"
					stat={{
						icon: Mail,
						label: workspace.t('ui.ws.dashboard.unread_mails'),
						value: String(data.unreadMails),
						sub: workspace.t('ui.ws.dashboard.in_inbox'),
					}}
				/>
			{/if}
			{#if session.hasModule('finance') && session.can('finance.read')}
				<StatTile
					href="/finance"
					stat={{
						icon: Wallet,
						label: workspace.t('ui.ws.dashboard.open_invoices'),
						value: workspace.i18n.money(data.openInvoices.total),
						sub:
							data.openInvoices.overdue > 0
								? workspace.t('ui.ws.dashboard.overdue_count', { count: data.openInvoices.overdue })
								: workspace.t('ui.ws.dashboard.invoice_count', { count: data.openInvoices.count }),
						tone: data.openInvoices.overdue > 0 ? 'danger' : 'default',
					}}
				/>
			{/if}
		</StatGroup>

		<div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
			{#if agendaPath}
				<section class="bg-card @container/agenda rounded-xl border p-4 shadow-[var(--shadow-sm)]">
					<header class="flex items-center gap-2">
						<div class="flex min-w-0 flex-wrap items-center gap-x-2">
							<h2 class="flex items-center gap-2 text-sm font-semibold">
								<CalendarDays class="size-4 shrink-0" aria-hidden="true" />
								{workspace.t(
									data.appointmentsToday.length ? 'ui.ws.dashboard.agenda' : 'ui.ws.dashboard.no_appointments',
								)}
							</h2>
							{#if data.appointmentsToday.length}<span class="text-muted-foreground text-sm">
									{workspace.t('ui.ws.dashboard.appointment_count', { count: data.appointmentsToday.length })}
								</span>{/if}
						</div>
						<Button variant="ghost" size="sm" class="ml-auto" href={href(agendaPath)}>
							{workspace.t(agendaPath === '/calendar' ? 'ui.ws.module.calendar' : 'ui.ws.visits.title')}<ChevronRight
								class="size-4"
							/>
						</Button>
					</header>
					{#if data.appointmentsToday.length}
						<ol
							class="mt-2 grid grid-cols-(--agenda-columns) [--agenda-columns:max-content_3px_minmax(0,1fr)_auto] @max-[19rem]/agenda:[--agenda-columns:max-content_3px_minmax(0,1fr)] gap-x-2 sm:gap-x-3"
						>
							{#each data.appointmentsToday as appointment, index (appointment.id)}
								{@const heading = headingOf(
									workspace,
									appointment,
									appointment.partyId ? data.names.get(appointment.partyId) : null,
								)}
								{@const detail = heading.detail || appointment.location}
								{#if appointment.start > now && (index === 0 || data.appointmentsToday[index - 1].start <= now)}
									<li
										class="relative col-[2/-1] my-1 h-px bg-[var(--destructive)]"
										aria-label={workspace.t('ui.ws.dashboard.now')}
									>
										<span class="absolute -top-[3px] -left-1 size-[7px] rounded-full bg-[var(--destructive)]"></span>
									</li>
								{/if}
								<li
									class="rise col-span-full grid grid-cols-1 supports-[grid-template-columns:subgrid]:grid-cols-subgrid"
									style:--i={index}
								>
									<a
										class="hover:bg-accent col-span-full grid grid-cols-(--agenda-columns) items-center gap-x-2 gap-y-0.5 rounded-md px-1 py-2 text-sm leading-snug supports-[grid-template-columns:subgrid]:grid-cols-subgrid sm:gap-x-3"
										href={href(
											agendaPath === '/calendar'
												? `/calendar?date=${today()}&appointment=${appointment.id}`
												: agendaPath,
										)}
									>
										<span class="row-span-2 grid min-w-12 text-[13px] leading-tight sm:min-w-14">
											<time datetime={appointment.start} class="font-semibold whitespace-nowrap tabular-nums">
												{workspace.i18n.time(appointment.start)}
											</time>
											<span class="text-foreground/80 text-xs">
												{minutesBetween(appointment.start, appointment.end)} min
											</span>
										</span>
										<span
											class="row-span-2 h-9 @max-[19rem]/agenda:row-span-3 @max-[19rem]/agenda:h-full rounded-full opacity-60"
											style:background={kindColor[appointment.kind]}
										></span>
										<span class="min-w-0 wrap-anywhere {appointment.end < now ? 'font-normal' : 'font-medium'}">
											{heading.name}
										</span>
										<span
											class="text-foreground/80 flex items-center gap-1.5 text-xs @max-[19rem]/agenda:col-start-1 @max-[19rem]/agenda:row-start-3"
										>
											<span
												class="size-1.5 shrink-0 rounded-full"
												aria-hidden="true"
												style:background={statusColor[appointment.status]}
											></span>
											{workspace.t(`ui.ws.appointment.status.${appointment.status}`)}
										</span>
										{#if detail}
											<span
												class="col-[3/-1] @max-[19rem]/agenda:row-span-2 text-foreground/80 text-[13px] wrap-anywhere"
											>
												{detail}
											</span>
										{/if}
									</a>
								</li>
							{/each}
							{#if data.appointmentsToday.every((row) => row.start <= now)}
								<li
									class="relative col-[2/-1] my-1 h-px bg-[var(--destructive)]"
									aria-label={workspace.t('ui.ws.dashboard.now')}
								>
									<span class="absolute -top-[3px] -left-1 size-[7px] rounded-full bg-[var(--destructive)]"></span>
								</li>
							{/if}
						</ol>
					{/if}
				</section>
			{/if}

			<!-- One line per kind («Überfällige Rechnungen: 7»), each leading to the list filtered to them; none, no card. -->
			{#if data.hints.length > 0}
				<SideCard card={{ icon: Bell, title: workspace.t('ui.ws.dashboard.hints'), count: data.hints.length }}>
					<div class="grid">
						{#each groupHints(data.hints) as group (group.kind)}
							{@const Icon = hintIcons[group.kind]}
							<a
								class="hover:bg-accent grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 rounded-md px-1 py-2"
								href={href(group.path)}
							>
								<Icon class="mt-0.5 size-4 {hintTone[group.kind]}" />
								<span class="grid min-w-0 text-[13px] leading-snug">
									<b class="font-semibold">{workspace.t(hintGroupLabels[group.kind], { count: group.count })}</b>
									<span class="text-muted-foreground truncate">{group.names.join(', ')}</span>
								</span>
							</a>
						{/each}
					</div>
				</SideCard>
			{/if}

			{#if session.hasModule('planner') && session.can('planner.read') && data.myTasks.length > 0}
				<SideCard
					card={{
						icon: SquareKanban,
						title: workspace.t('ui.ws.dashboard.my_tasks'),
						count: data.myTasks.length,
						addLabel: workspace.t('ui.ws.command.new_task'),
					}}
					onadd={session.can('planner.write') ? () => quick.task() : undefined}
				>
					<div class="grid">
						{#each data.myTasks as task (task.id)}
							<a
								class="min-w-0 hover:bg-accent flex h-9 items-center gap-2 rounded-md px-1 text-sm"
								href={href(`/planner/${task.id}`)}
							>
								<span class="bg-input size-2 shrink-0 rounded-full"></span>
								<span class="min-w-0 flex-1 truncate">{task.title}</span>
								{#if task.dueDate}<span
										class="shrink-0 text-xs {task.dueDate < today() ? 'text-destructive' : 'text-muted-foreground'}"
									>
										{workspace.i18n.date(task.dueDate)}
									</span>{/if}
							</a>
						{/each}
					</div>
				</SideCard>
			{/if}
			{#if session.can('audit.read')}
				<section
					class="bg-card rounded-xl border p-4 shadow-[var(--shadow-sm)] lg:col-start-1 lg:row-start-2 {session.hasModule(
						'planner',
					)
						? ''
						: 'lg:col-span-2'}"
				>
					<header class="mb-2 flex items-center gap-2">
						<h2 class="flex items-center gap-2 text-sm font-semibold">
							<History class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.dashboard.recent_activity')}
						</h2>
						<Button variant="ghost" size="sm" class="ml-auto" href={href('/activity')}>
							{workspace.t('ui.ws.notifications.show_all')}<ChevronRight class="size-4" />
						</Button>
					</header>
					<ActivityFeed entries={data.activity} {actors} />
				</section>
			{/if}
		</div>
	{/snippet}
</AsyncView>
