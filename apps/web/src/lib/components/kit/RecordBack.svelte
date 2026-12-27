<script lang="ts">
	import { onMount } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { type RecordHeading, useMobileHeading } from '#lib/features/shell/mobile-heading.svelte';
	import { href } from '#lib/navigation';
	let { back, menu }: RecordHeading = $props();
	const heading = useMobileHeading();
	onMount(() => heading.register(() => ({ back, menu })));
</script>

<a
	class="text-muted-foreground hover:text-foreground hidden h-7 items-center gap-1 pr-2 text-[13px] transition-transform hover:-translate-x-0.5 md:inline-flex"
	href={href(back.path)}
>
	<ChevronLeft class="size-4" aria-hidden="true" />{back.label}
</a>
