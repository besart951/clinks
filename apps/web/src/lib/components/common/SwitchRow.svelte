<!--
	One setting that is on or off: the text on the left, the switch on the right, the whole row its label. Help sits
	behind an «i» (`help`), never as permanent text; the row keeps room for the switch's wider hit area.
-->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		label,
		help,
		checked = $bindable(false),
		...rest
	}: { label: string; help?: string } & Omit<ComponentProps<typeof Switch>, 'id'> = $props();
	const workspace = useWorkspace();
	const id = $props.id();
</script>

<div class="flex min-h-11 items-center justify-between gap-3 pe-3 text-sm">
	<span class="flex min-w-0 items-center gap-1">
		<label for={id} class="min-w-0">{label}</label>
		{#if help}<Toggletip label={workspace.t('ui.ws.help.about', { topic: label })}>{help}</Toggletip>{/if}
	</span>
	<Switch {id} bind:checked {...rest} />
</div>
