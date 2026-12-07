<!--
	Where an account, its data or a subscription is ended: one card at the end of the page, set apart in red, with
	what will happen and one button. The button opens the confirmation the page needs (`onaction`).
-->
<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { Button } from '@clinks/ui/components/ui/button';

	let {
		zone,
		onaction,
	}: {
		zone: { title: string; description: string; action: string; busy?: boolean };
		onaction: () => void;
	} = $props();
	const id = $props.id();
</script>

<section class="border-destructive/40 rounded-xl border p-4" aria-labelledby={id}>
	<h2 {id} class="text-destructive flex items-center gap-2 text-[15px] font-semibold">
		<TriangleAlert class="size-4" aria-hidden="true" />{zone.title}
	</h2>
	<p class="text-muted-foreground mt-1 text-sm">{zone.description}</p>
	<Button variant="destructive" class="mt-3" disabled={zone.busy} onclick={onaction}>{zone.action}</Button>
</section>
