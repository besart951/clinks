<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import Check from '@lucide/svelte/icons/check';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import * as Command from '@clinks/ui/components/ui/command';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { createOptionSearch, type SearchOption } from './option-search';
	let {
		translate,
		id,
		display,
		value,
		options,
		placeholder = '',
		label,
		searchLabel,
		focusOnMount = false,
		invalid = false,
		size = 'default',
		class: className = 'w-full',
		onchange,
		onopen,
	}: {
		translate?: (key: string) => string;
		id?: string;
		display?: string;
		value: string;
		options: SearchOption[];
		placeholder?: string;
		label?: string;
		searchLabel?: string;
		focusOnMount?: boolean;
		invalid?: boolean;
		size?: 'sm' | 'default';
		class?: string;
		onchange: (value: string) => void;
		onopen?: () => void;
	} = $props();
	let trigger: HTMLButtonElement | null = $state(null);
	onMount(() => {
		if (focusOnMount) trigger?.focus();
	});
	const workspace = untrack(() => (translate ? null : useWorkspace()));
	const t = (key: string) => (translate ? translate(key) : workspace!.t(key));
	const phone = new MediaQuery('max-width: 639px');
	const Root = $derived(phone.current ? Dialog.Root : Popover.Root);
	const Trigger = $derived(phone.current ? Dialog.Trigger : Popover.Trigger);
	let open = $state(false);
	let query = $state('');
	let limit = $state(20);
	const search = $derived(createOptionSearch(options));
	const matches = $derived(search(query));
	const selected = $derived(options.find((option) => option.value === value)?.label ?? placeholder);
	const prompt = $derived(searchLabel ?? t('ui.ws.shell.search'));
	function handleOpen(next: boolean) {
		if (next) {
			query = '';
			limit = 20;
			onopen?.();
		}
	}
</script>

{#snippet results()}
	<Command.Root shouldFilter={false}>
		<Command.Input aria-label={prompt} placeholder={prompt} bind:value={query} oninput={() => (limit = 20)} />
		<Command.List class="max-h-[min(45dvh,18rem)] overflow-y-auto">
			{#if matches.length === 0}<p role="status" class="p-3 text-sm">{t('ui.ws.command.empty')}</p>{/if}
			{#each matches.slice(0, limit) as option (option.value)}
				<Command.Item
					value={'option-' + option.value}
					onSelect={() => {
						open = false;
						onchange(option.value);
					}}
				>
					<Check class={option.value === value ? 'size-4 shrink-0' : 'size-4 shrink-0 opacity-0'} />
					<span class="min-w-0 break-words">{option.label}</span>
					{#if option.detail}<small class="text-muted-foreground ml-auto min-w-0 break-words">
							{option.detail}
						</small>{/if}
				</Command.Item>
			{/each}
			{#if matches.length > limit}
				<Command.Item value="more" onSelect={() => (limit += 20)}>{t('ui.load_more')}</Command.Item>
			{/if}
		</Command.List>
	</Command.Root>
{/snippet}

<Root bind:open onOpenChange={handleOpen}>
	<Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				bind:ref={trigger}
				{id}
				variant="outline"
				{size}
				class={'min-w-0 justify-between font-normal ' + className}
				aria-label={label ?? (id ? undefined : placeholder || display || prompt)}
				aria-invalid={invalid || undefined}
				role="combobox"
				aria-expanded={open}
			>
				<span class="truncate">{display ?? selected}</span><ChevronsUpDown class="size-4 shrink-0 opacity-50" />
			</Button>
		{/snippet}
	</Trigger>
	{#if phone.current}
		<Dialog.Content closeLabel={t('ui.ws.close')} class="top-3 translate-y-0 gap-2">
			<Dialog.Title class="pr-8">{label ?? prompt}</Dialog.Title>
			{@render results()}
		</Dialog.Content>
	{:else}
		<Popover.Content
			align="start"
			class="w-(--bits-popover-anchor-width) min-w-52 max-w-[calc(100vw-1rem)] max-h-(--bits-popover-content-available-height) overflow-y-auto p-0"
		>
			{@render results()}
		</Popover.Content>
	{/if}
</Root>
