<script lang="ts">
	import type { Component } from 'svelte';
	import UploadCloud from '@lucide/svelte/icons/cloud-upload';

	/**
	 * A quiet dashed area for picking one file, by click, keyboard or drop. The real file field lies over the whole
	 * area (invisible), so it is the focusable control and screen readers announce it by `label`.
	 */
	let {
		id,
		label,
		hint,
		accept,
		disabled = false,
		icon: Icon = UploadCloud,
		onpick,
	}: {
		id?: string;
		label: string;
		hint?: string;
		accept?: string;
		disabled?: boolean;
		icon?: Component<{ class?: string }>;
		onpick: (file: File) => void;
	} = $props();
	const uid = $props.id();
	let over = $state(false);
</script>

<div
	class="group hover:border-foreground/30 hover:bg-muted/40 focus-within:ring-ring/50 relative grid min-w-0 justify-items-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center transition-colors focus-within:ring-[3px] {over
		? 'bg-muted border-foreground/40'
		: ''}"
	role="group"
	aria-label={label}
	ondragover={(e) => {
		e.preventDefault();
		over = true;
	}}
	ondragleave={() => (over = false)}
	ondrop={(e) => {
		e.preventDefault();
		over = false;
		const file = e.dataTransfer?.files[0];
		if (file && !disabled) onpick(file);
	}}
>
	<span
		class="bg-background text-muted-foreground group-hover:text-foreground mb-1 grid size-8 place-items-center rounded-lg border transition-colors"
		aria-hidden="true"
	>
		<Icon class="size-4" />
	</span>
	<label for={id ?? uid} class="text-xs font-medium">{label}</label>
	{#if hint}<span class="text-muted-foreground text-[11px]">{hint}</span>{/if}
	<input
		id={id ?? uid}
		type="file"
		{accept}
		{disabled}
		class="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
		onchange={(e) => {
			const file = e.currentTarget.files?.[0];
			e.currentTarget.value = '';
			if (file) onpick(file);
		}}
	/>
</div>
