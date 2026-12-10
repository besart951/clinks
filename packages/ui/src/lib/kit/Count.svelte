<!--
	A count beside a label (active filters, unread mail, hidden people, a navigation badge): the number in its tone on
	a light wash of it. `label` is what a screen reader hears instead of the bare number («3 ungelesen»).
-->
<script lang="ts">
	type Tone = 'primary' | 'warning' | 'muted';
	let { value, tone = 'primary', label }: { value: number; tone?: Tone; label?: string } = $props();
	const tones = {
		primary: 'tint-primary text-primary font-semibold',
		warning: 'tint-warning text-warning font-semibold',
		muted: 'bg-muted-foreground/15 text-muted-foreground',
	} satisfies Record<Tone, string>;
</script>

<span
	class="inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[11px] leading-none tabular-nums {tones[
		tone
	]}"
>
	{#if label}<span aria-hidden="true">{value}</span><span class="sr-only">{label}</span>{:else}{value}{/if}
</span>
