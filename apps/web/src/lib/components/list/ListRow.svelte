<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';
	import * as ContextMenu from '@clinks/ui/components/ui/context-menu';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { printKey, type ListModel } from '#lib/features/list/list-model.svelte';
	import { RowGesture } from '#lib/features/list/row-gesture.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ListMenuItems from './ListMenuItems.svelte';

	/**
	 * One entry of a selectable list: a click per `ListModel.press`, a checkbox, the inline actions on hover, a
	 * right-click menu and, on a touch screen, swiping and a long press. The caller gives only the content.
	 */
	let { list, item, children }: { list: ListModel<T, string>; item: T; children: Snippet } = $props();
	const workspace = useWorkspace();
	const selected = $derived(list.has(item));
	const label = $derived(list.label(item));
	const inline = $derived(list.actions.inline(item));
	/** Tiles (a grid of cards): the checkbox and the buttons float over the card's corners. */
	const tiles = $derived(list.layout === 'tiles');
	const start = $derived(list.actions.swipe('start', item));
	const end = $derived(list.actions.swipe('end', item));
	const gesture = new RowGesture({
		canSwipe: (side) => (side === 'start' ? start : end) !== null,
		swiped: (side) => {
			const action = side === 'start' ? start : end;
			if (action) void list.run(action, [item]);
		},
		longPressed: () => {
			list.pick(item);
			navigator.vibrate?.(10);
		},
	});
	/** The action a swipe would run now, shown behind the row. */
	const revealed = $derived(gesture.dx > 0 ? start : gesture.dx < 0 ? end : null);
	let lastPointer = 'mouse';

	function click(event: MouseEvent) {
		if (gesture.swallowClick()) return;
		list.press(event, item);
	}

	/**
	 * The menu trigger's props without its own long press on touch screens: there a long press picks entries,
	 * as on phones; the right-click menu is for mouse and keyboard.
	 */
	function menuTrigger(props: Record<string, unknown>) {
		const {
			onpointerdown: _down,
			onpointermove: _move,
			onpointerup: _up,
			onpointercancel: _cancel,
			oncontextmenu,
			...rest
		} = props;
		return {
			...rest,
			oncontextmenu: (event: MouseEvent) => {
				if (lastPointer === 'touch') {
					event.preventDefault();
					return;
				}
				list.focusMenu(item);
				(oncontextmenu as (event: MouseEvent) => void)(event);
			},
		};
	}
</script>

<ContextMenu.Root>
	<ContextMenu.Trigger>
		{#snippet child({ props })}
			<li
				{...menuTrigger(props)}
				class="@container/row group/row relative overflow-hidden touch-pan-y {tiles
					? 'rounded-xl border'
					: ''} {selected ? (tiles ? 'ring-primary bg-muted ring-2' : 'bg-muted') : ''}"
				data-selected={selected || undefined}
				data-row={list.id(item)}
				draggable={list.drag ? true : undefined}
				ondragstart={(event) => list.drag?.(event, item)}
				onpointerdown={(event) => {
					lastPointer = event.pointerType;
					gesture.down(event);
				}}
				onpointermove={(event) => gesture.move(event)}
				onpointerup={(event) => gesture.up(event)}
				onpointercancel={() => gesture.cancel()}
			>
				{#if revealed}
					{@const Icon = revealed.icon([item])}
					<div
						class="absolute inset-0 flex items-center px-5 text-sm font-medium text-white {revealed.destructive
							? 'bg-destructive'
							: 'bg-primary'} {gesture.dx > 0 ? 'justify-start' : 'justify-end'}"
						aria-hidden="true"
					>
						<Icon class="size-5" />
					</div>
				{/if}
				<div
					class="bg-background relative flex items-stretch {gesture.swiping ? '' : 'transition-transform'} {selected
						? 'bg-muted'
						: 'hover:bg-muted/60'}"
					style:translate="{gesture.dx}px 0"
				>
					<span class={tiles ? 'absolute start-2 top-2 z-[1] flex' : 'flex items-center ps-3 pe-2'}>
						<Checkbox
							checked={selected}
							onCheckedChange={() => list.toggle(item)}
							aria-label={workspace.t('ui.ws.select', { name: label })}
							class="after:-inset-x-2 transition-opacity {selected || list.many
								? ''
								: 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:hidden'}"
						/>
					</span>
					<!-- The row still receives clicks between its actions, which now take up their own space. -->
					<button
						type="button"
						class="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset {tiles
							? ''
							: 'after:absolute after:inset-y-0 after:end-0 after:w-1/2'}"
						data-row-main
						aria-current={selected && !list.many ? true : undefined}
						onclick={click}
					>
						{@render children()}
					</button>
					{#if inline.length > 0}
						<!-- On narrow rows wrap the actions so hovering the subject never puts an action under the pointer. -->
						<div
							class="bg-muted pointer-events-none hidden items-center gap-0.5 px-1 sm:px-2 group-focus-within/row:flex group-hover/row:flex [@media(hover:none)]:!hidden {tiles
								? 'absolute end-1 top-1 rounded-md py-0.5 shadow-xs'
								: 'relative flex-none flex-wrap content-center justify-end'} {tiles
								? ''
								: inline.length > 4
									? '@max-sm/row:max-w-28'
									: '@max-sm/row:max-w-20'}"
						>
							{#each inline as action (action.id)}
								{@const Icon = action.icon([item])}
								{@const pressed = action.pressed?.([item])}
								<button
									type="button"
									class="pointer-events-auto hover:bg-background text-muted-foreground hover:text-foreground grid size-7 place-items-center rounded-md {action.destructive
										? 'hover:text-destructive'
										: ''}"
									aria-label={action.label([item])}
									title={action.key
										? `${action.label([item])} (${printKey(action.key, (key) => workspace.t(key))})`
										: action.label([item])}
									aria-pressed={pressed}
									onclick={() => list.run(action, [item])}
								>
									<Icon class="size-4 {pressed ? (action.pressedClass ?? 'text-foreground') : ''}" />
								</button>
							{/each}
						</div>
					{/if}
				</div>
			</li>
		{/snippet}
	</ContextMenu.Trigger>
	<ContextMenu.Content class="w-60">
		{@const targets = list.targets(item)}
		<ContextMenu.Label class="text-muted-foreground truncate text-xs font-normal">
			{targets.length > 1 ? workspace.t('ui.ws.selected', { count: targets.length }) : label}
		</ContextMenu.Label>
		<ListMenuItems {list} items={targets} kind="context" />
	</ContextMenu.Content>
</ContextMenu.Root>
