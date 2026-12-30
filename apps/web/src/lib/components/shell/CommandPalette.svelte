<script lang="ts">
	import { computeCommandScore } from 'bits-ui';
	import Zap from '@lucide/svelte/icons/zap';
	import PanelLeft from '@lucide/svelte/icons/panel-left';
	import UserRound from '@lucide/svelte/icons/user-round';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import ListTodo from '@lucide/svelte/icons/list-todo';
	import Mail from '@lucide/svelte/icons/mail';

	import * as Command from '@clinks/ui/components/ui/command';
	import { CommandSearch, type CommandEntry } from '#lib/features/shell/command-search.svelte';
	import { workspaceCommands } from '#lib/features/shell/command-sources';
	import { navigate } from '#lib/navigation';
	import { useQuickCreate } from '#lib/features/shell/quick-create.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { open = $bindable(false) }: { open: boolean } = $props();
	const workspace = useWorkspace();
	const search = new CommandSearch(workspaceCommands(workspace));
	const quick = useQuickCreate();
	const icons = {
		actions: Zap,
		pages: PanelLeft,
		contacts: UserRound,
		appointments: CalendarDays,
		invoices: ReceiptText,
		tasks: ListTodo,
		mails: Mail,
	} satisfies Record<CommandEntry['group'], typeof Zap>;
	const groups = Object.entries(icons);

	// Opened by the shortcut, the search button or the dialog itself: load fresh entries each time.
	$effect(() => {
		if (!open) return;
		void search.load();
		return () => search.clear();
	});

	// Match visible words and strong abbreviations. UUIDs and unrelated letters in
	// separate words must not put a command ahead of the contact being searched for.
	function score(_id: string, query: string, keywords: string[] = []) {
		const visible = keywords.join(' ').trim().toLocaleLowerCase();
		const needle = query.trim().toLocaleLowerCase();
		if (!needle || visible.startsWith(needle)) return 1;
		const match = computeCommandScore(visible, needle);
		if (visible.includes(needle)) return Math.max(match, 0.5);
		return match >= 0.5 ? match : 0;
	}
	function onOpenChange(next: boolean) {
		open = next;
	}

	async function choose(entry: CommandEntry) {
		open = false;
		if (entry.create) quick[entry.create]();
		else await navigate(entry.path);
	}
</script>

<Command.Dialog
	{open}
	{onOpenChange}
	filter={score}
	showCloseButton
	closeLabel={workspace.t('ui.ws.close')}
	title={workspace.t('ui.ws.command.title')}
	description={workspace.t('ui.ws.command.description')}
>
	<Command.Input
		aria-label={workspace.t('ui.ws.shell.search')}
		placeholder={workspace.t('ui.ws.command.placeholder')}
	/>
	<Command.List aria-label={workspace.t('ui.ws.shell.search')}>
		<Command.Empty>{search.loading ? workspace.t('ui.loading') : workspace.t('ui.ws.command.empty')}</Command.Empty>
		{#each groups as [group, Icon] (group)}
			{@const entries = search.entries.filter((entry) => entry.group === group)}
			{#if entries.length > 0}
				<Command.Group heading={workspace.t(`ui.ws.command.group_${group}`)}>
					{#each entries as entry (entry.id)}
						<Command.Item
							class="min-h-9 data-selected:bg-accent pointer-coarse:min-h-11 [&>svg:last-child]:hidden"
							value={entry.id}
							keywords={[entry.label, entry.detail]}
							onSelect={() => choose(entry)}
						>
							<Icon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span class="grid min-w-0 flex-1 items-baseline gap-x-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)]">
								<span class="min-w-0 font-medium wrap-anywhere">{entry.label}</span>
								{#if entry.detail}<span class="text-foreground/75 min-w-0 wrap-anywhere text-xs sm:text-end">
										{entry.detail}
									</span>{/if}
							</span>
						</Command.Item>
					{/each}
				</Command.Group>
			{/if}
		{/each}
	</Command.List>
</Command.Dialog>
