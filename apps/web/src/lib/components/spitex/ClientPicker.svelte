<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Command from '@clinks/ui/components/ui/command';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { PartyView } from '#lib/data/parties';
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
				class="opacity-0 transition-opacity group-focus-within/open:opacity-100 group-hover/open:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
				aria-label={workspace.t('ui.ws.spitex.plan_for_client')}
				title={workspace.t('ui.ws.spitex.plan_for_client')}
			>
				<Plus class="size-4" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content align="end" class="w-72 max-w-[calc(100vw-1rem)] p-0">
		<Command.Root shouldFilter={false}>
			<Command.Input aria-label={prompt} placeholder={prompt} bind:value={query} />
			<Command.List class="max-h-[min(45dvh,18rem)] overflow-y-auto">
				{#if oncreate}
					<Command.Item value="new" onSelect={() => choose(oncreate)}>
						<UserPlus class="size-4 shrink-0" />{workspace.t('ui.ws.spitex.new_client')}
					</Command.Item>
					<Command.Separator />
				{/if}
				{#if matches.length === 0}<p role="status" class="p-3 text-sm">{workspace.t('ui.ws.command.empty')}</p>{/if}
				{#each matches as { client } (client.id)}
					<Command.Item value={'client-' + client.id} onSelect={() => choose(() => onpick(client))}>
						<span class="min-w-0 break-words">{client.name}</span>
					</Command.Item>
				{/each}
			</Command.List>
		</Command.Root>
	</Popover.Content>
</Popover.Root>
