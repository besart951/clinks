<script lang="ts">
	import type { Component } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import UploadCloud from '@lucide/svelte/icons/cloud-upload';

	/**
	 * A quiet dashed area for picking files, by click, keyboard or drop. The real file field lies over the whole
	 * area (invisible), so it is the focusable control and screen readers announce it by `label`; its `id`, `accept` and
	 * `disabled` pass through.
	 */
	let {
		label,
		hint,
		icon: Icon = UploadCloud,
		onpick,
		...field
	}: {
		label: string;
		hint?: string;
		icon?: Component<{ class?: string }>;
		onpick: (file: File) => void;
	} & Pick<HTMLInputAttributes, 'id' | 'accept' | 'disabled' | 'multiple'> = $props();
	const uid = $props.id();
	const id = $derived(field.id ?? uid);
	let over = $state(false);
	function pick(files?: FileList | null) {
		if (!files || field.disabled) return;
		for (const file of Array.from(files)) {
			onpick(file);
			if (!field.multiple) break;
		}
	}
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
		pick(e.dataTransfer?.files);
	}}
>
	<span
		class="bg-background text-muted-foreground group-hover:text-foreground mb-1 grid size-8 place-items-center rounded-lg border transition-colors"
		aria-hidden="true"
	>
		<Icon class="size-4" />
	</span>
	<label for={id} class="text-xs font-medium">{label}</label>
	{#if hint}<span class="text-muted-foreground text-[11px]">{hint}</span>{/if}
	<input
		{...field}
		{id}
		type="file"
		class="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
		onchange={(e) => {
			pick(e.currentTarget.files);
			e.currentTarget.value = '';
		}}
	/>
</div>
