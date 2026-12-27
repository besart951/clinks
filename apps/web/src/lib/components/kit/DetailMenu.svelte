<script lang="ts">
	import type { Snippet } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Menu from '@lucide/svelte/icons/menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { getSidebarContext } from '@clinks/ui/components/ui/sidebar';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		children,
		label,
		hasActions = true,
		variant = 'ghost',
	}: { children: Snippet; label?: string; hasActions?: boolean; variant?: 'ghost' | 'outline' } = $props();
	const workspace = useWorkspace();
	const sidebar = getSidebarContext();
	let trigger = $state<HTMLElement | null>(null);
	let openNavigation = false;
</script>

{#if sidebar.mobile || hasActions}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					bind:ref={trigger}
					variant={sidebar.mobile ? 'ghost' : variant}
					size={variant === 'outline' ? 'icon' : 'icon-sm'}
					class="max-md:size-11"
					aria-label={label ?? workspace.t('ui.ws.more_actions')}
				>
					<Ellipsis class="size-4 max-md:size-[1.375rem]" aria-hidden="true" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content
			align="end"
			onCloseAutoFocus={(event) => {
				if (!openNavigation) return;
				openNavigation = false;
				if (sidebar.mobile && trigger) {
					event.preventDefault();
					sidebar.toggle(trigger);
				}
			}}
		>
			{#if sidebar.mobile}
				<DropdownMenu.Item onclick={() => (openNavigation = true)}>
					<Menu class="size-4" />{workspace.t('ui.ws.shell.main_navigation')}
				</DropdownMenu.Item>
				{#if hasActions}<DropdownMenu.Separator />{/if}
			{/if}
			{@render children()}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
