<script lang="ts">
	import type { PickerField } from './picker-field.ts';
	import { onMount, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Check from '@lucide/svelte/icons/check';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import * as Command from '@clinks/ui/components/ui/command';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { createOptionSearch, type SearchOption } from './option-search';
	let {
		field = {},
		source,
		value,
		onchange,
	}: {
		field?: PickerField & { display?: string; focusOnMount?: boolean };
		source: {
			options: SearchOption[];
			translate?: (key: string) => string;
			searchLabel?: string;
			onopen?: () => void;
		};
		value: string;
		onchange: (value: string) => void;
	} = $props();
	const {
		id,
		display,
		placeholder = '',
		label,
		focusOnMount = false,
		invalid = false,
		size = 'default',
		class: className = 'w-full',
	} = $derived(field);
	const { options, translate, searchLabel, onopen } = $derived(source);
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
	// A resize can move the anchor below the bottom of a scrolling sheet. Floating UI then
	// places the last results outside the viewport, even with collision detection enabled.
	$effect(() => {
		if (!open || phone.current || !trigger) return;
		const anchor = trigger;
		const reveal = () => anchor.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
		const frame = requestAnimationFrame(reveal);
		window.addEventListener('resize', reveal);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener('resize', reveal);
		};
	});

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
		<Command.List aria-label={prompt} class="max-h-[min(45dvh,18rem)] overflow-y-auto">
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
			<!-- The same field as a plain choice (select trigger): one look whether or not the list can be searched. -->
			<button
				{...props}
				bind:this={trigger}
				type="button"
				{id}
				data-size={size}
				class={'border-input dark:bg-input/30 dark:hover:bg-input/40 focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 flex min-w-0 items-center justify-between gap-1.5 rounded-lg border bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-3 aria-invalid:ring-3 data-[size=default]:h-8 data-[size=sm]:h-7 ' +
					className}
				aria-label={label ?? (id ? undefined : placeholder || display || prompt)}
				aria-invalid={invalid || undefined}
				role="combobox"
				aria-expanded={open}
			>
				<span class="truncate {value || display ? '' : 'text-muted-foreground'}">
					{display ?? selected}
				</span><ChevronDown class="text-muted-foreground pointer-events-none size-4 shrink-0" />
			</button>
		{/snippet}
	</Trigger>
	{#if phone.current}
		<Dialog.Content closeLabel={t('ui.ws.close')} class="top-3 translate-y-0 gap-2">
			<Dialog.Title class="pr-8">{label ?? prompt}</Dialog.Title>
			{@render results()}
		</Dialog.Content>
	{:else}
		<Popover.Content
			collisionPadding={8}
			align="start"
			class="w-(--bits-popover-anchor-width) min-w-52 max-w-[calc(100vw-1rem)] max-h-(--bits-popover-content-available-height) overflow-y-auto p-0"
		>
			{@render results()}
		</Popover.Content>
	{/if}
</Root>
