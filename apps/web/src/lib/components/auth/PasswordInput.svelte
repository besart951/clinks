<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import { Input } from '@clinks/ui/components/ui/input';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		value = $bindable(''),
		disabled,
		...attributes
	}: Omit<HTMLInputAttributes, 'type' | 'value' | 'files'> & {
		value?: string;
	} = $props();
	const workspace = useWorkspace();
	let visible = $state(false);
</script>

<div class="relative min-w-0">
	<Input
		{...attributes}
		{disabled}
		type={visible ? 'text' : 'password'}
		class="h-10 pe-11 [&::-ms-reveal]:hidden"
		bind:value
	/>
	<button
		type="button"
		class="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute end-0 top-0 grid size-10 max-md:size-11 place-items-center rounded-md focus-visible:ring-2"
		title={workspace.t(visible ? 'ui.ws.auth.hide_password' : 'ui.ws.auth.show_password')}
		aria-controls={attributes.id}
		{disabled}
		onmousedown={(event) => event.preventDefault()}
		onclick={() => (visible = !visible)}
	>
		{#if visible}<EyeOff size={17} aria-hidden="true" />{:else}<Eye size={17} aria-hidden="true" />{/if}
		<span class="sr-only">{workspace.t(visible ? 'ui.ws.auth.hide_password' : 'ui.ws.auth.show_password')}</span>
	</button>
</div>
