<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Command from '@clinks/ui/components/ui/command';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import Initials from '@clinks/ui/kit/Initials.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { PartyView } from '#lib/data/parties/directory';
	import { createOptionSearch } from '../common/option-search';

	/**
	 * The «+» of the open visits: plan another visit for a client already in care, or, with `oncreate`, take on a new
	 * one. Shown on hover and keyboard focus; always on touch screens, which cannot hover.
	 */
	let {
		clients,
		onpick,
		oncreate,
	}: { clients: PartyView[]; onpick: (client: PartyView) => void; oncreate?: () => void } = $props();
	const workspace = useWorkspace();
	let open = $state(false);
	let query = $state('');
	const search = $derived(
		createOptionSearch(clients.map((client) => ({ value: client.id, label: client.name, client }))),
	);
	const matches = $derived(search(query).slice(0, 30));
	const prompt = $derived(workspace.t('ui.ws.spitex.search_client'));

	function choose(run: () => void) {
		open = false;
		run();
	}
</script>

<Popover.Root bind:open onOpenChange={(next) => next && (query = '')}>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-sm"
				class="pointer-coarse:size-11 opacity-0 transition-opacity group-focus-within/open:opacity-100 group-hover/open:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
				aria-label={workspace.t('ui.ws.spitex.plan_for_client')}
				title={workspace.t('ui.ws.spitex.plan_for_client')}
			>
				<Plus class="size-4" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<!-- One panel like a launcher: the search on top, roomy rows with the person's initials, the new client below. -->
	<Popover.Content
		align="start"
		collisionPadding={8}
		class="w-80 max-w-[calc(100vw-1rem)] max-h-(--bits-popover-content-available-height) overflow-y-auto rounded-2xl p-0 shadow-xl"
	>
		<Command.Root shouldFilter={false} class="rounded-none bg-transparent">
			<Command.Input aria-label={prompt} placeholder={prompt} bind:value={query} class="h-12 text-base" />
			<Command.List aria-label={prompt} class="max-h-[min(50dvh,20rem)] overflow-y-auto p-1.5">
				{#if matches.length === 0}<p role="status" class="text-muted-foreground px-3 py-6 text-center text-sm">
						{workspace.t('ui.ws.command.empty')}
					</p>{/if}
				{#each matches as { client } (client.id)}
					<Command.Item
						value={'client-' + client.id}
						class="h-11 gap-3 rounded-lg px-2.5 text-[15px]"
						onSelect={() => choose(() => onpick(client))}
					>
						<Initials name={client.name} size="sm" />
						<span class="min-w-0 truncate">{client.name}</span>
					</Command.Item>
				{/each}
			</Command.List>
			{#if oncreate}
				<div class="border-t p-1.5">
					<Command.Item
						value="new"
						class="bg-muted/60 h-11 gap-3 rounded-lg px-2.5 text-[15px] font-medium"
						onSelect={() => choose(oncreate)}
					>
						<UserPlus class="size-5 shrink-0" />{workspace.t('ui.ws.spitex.new_client')}
					</Command.Item>
				</div>
			{/if}
		</Command.Root>
	</Popover.Content>
</Popover.Root>
