<!--
	The calendar page's actions: the one primary «Neu» (a visit, a task or an appointment, by what is on show) and «⋯»
	with the other things to start from here. On a phone the plus stays in the header so it never covers a day or a board action.
	The other items appear in the toolbar menu.
-->
<script lang="ts">
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Inbox from '@lucide/svelte/icons/inbox';
	import ListTodo from '@lucide/svelte/icons/list-todo';
	import Plus from '@lucide/svelte/icons/plus';
	import Printer from '@lucide/svelte/icons/printer';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import type { CalendarPage } from '#lib/features/calendar/calendar-page.svelte';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { page, mode, onprint }: { page: CalendarPage; mode: 'full' | 'compact' | 'menu'; onprint: () => void } =
		$props();
	const workspace = useWorkspace();
	const inbox = $derived(page.hours.count);
</script>

{#snippet items()}
	{#if page.bookingInbox}<DropdownMenu.Item onclick={() => navigate('/settings/booking?section=inbox')}>
			<Inbox class="size-4" />{workspace.t('ui.ws.booking.title')}{inbox ? ` (${inbox})` : ''}
		</DropdownMenu.Item>{/if}
	{#if page.canWriteTasks && !page.taskBoard}<DropdownMenu.Item onclick={() => page.newTask()}>
			<ListTodo class="size-4" />{workspace.t('ui.ws.command.new_task')}
		</DropdownMenu.Item>{/if}
	{#if page.canWrite && page.taskBoard}<DropdownMenu.Item onclick={() => page.create(page.model.anchor, 9 * 60)}>
			<CalendarPlus class="size-4" />{workspace.t('ui.ws.command.new_appointment')}
		</DropdownMenu.Item>{/if}
	{#if page.ownList}<DropdownMenu.Item onclick={onprint}>
			<Printer class="size-4" />{workspace.t('ui.ws.spitex.print_plan')}
		</DropdownMenu.Item>{/if}
{/snippet}

{#if mode === 'menu'}{@render items()}{:else}
	{#if page.canCreate}
		{@const label = workspace.t(page.newLabel)}
		<Button
			size={mode === 'compact' ? 'icon' : 'default'}
			class={mode === 'compact' ? 'size-10' : undefined}
			onclick={() => page.newItem()}
			aria-keyshortcuts="N"
			aria-label={label}
			title={mode === 'compact' ? label : undefined}
		>
			<Plus class="size-5 md:size-4" aria-hidden="true" />
			{#if mode === 'full'}{label}{/if}
		</Button>{/if}
	{#if mode === 'full' && page.hasMore}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}<Button {...props} variant="outline" size="icon" class="relative">
						<Ellipsis class="size-4" /><span class="sr-only">{workspace.t('ui.ws.more_actions')}</span>
						{#if page.bookingInbox && inbox}<span
								class="bg-primary text-primary-foreground absolute -end-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full px-1 text-[11px] tabular-nums"
							>
								<span aria-hidden="true">{inbox}</span><span class="sr-only">
									{workspace.t('ui.ws.booking.title')} ({inbox})
								</span>
							</span>{/if}
					</Button>{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-60">{@render items()}</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
{/if}
