<!--
	One setting that is on or off: the text on the left, the switch on the right, the whole row its label. Help sits
	behind an «i» (`help`), never as permanent text; the row keeps room for the switch's wider hit area. Options that
	only matter while the setting is on go in `children`: they appear indented under the row once it is switched on.
-->
<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		label,
		help,
		checked = $bindable(false),
		children,
		...rest
	}: { label: string; help?: string; children?: Snippet } & Omit<
		ComponentProps<typeof Switch>,
		'id' | 'children'
	> = $props();
	const workspace = useWorkspace();
	const id = $props.id();
</script>

{#snippet row()}
	<div class="touch-target flex min-h-11 items-center justify-between gap-3 pe-3 text-sm">
		<span class="flex min-w-0 items-center gap-1 max-md:[&>.toggletip]:size-11">
			<label for={id} class="min-w-0 max-md:hyphens-auto max-md:wrap-anywhere">{label}</label>
			{#if help}<Toggletip label={workspace.t('ui.ws.help.about', { topic: label })}>{help}</Toggletip>{/if}
		</span>
		<Switch {id} bind:checked {...rest} />
	</div>
{/snippet}

{#if children}<div class="grid min-w-0">
		{@render row()}
		{#if checked}<div
				class="mb-2 ms-1 grid min-w-0 animate-[rise_var(--dur-2)_var(--ease-out)] gap-1 border-s-2 ps-3 motion-reduce:animate-none"
			>
				{@render children()}
			</div>{/if}
	</div>{:else}{@render row()}{/if}
