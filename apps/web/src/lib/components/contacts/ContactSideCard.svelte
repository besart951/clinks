<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SideCardSpec } from '@clinks/ui/kit/SideCard.svelte';
	import ContactCard from './ContactCard.svelte';
	let { id, card, onadd, children }: { id: string; card: SideCardSpec; onadd?: () => void; children: Snippet } =
		$props();
</script>

<ContactCard
	section={{
		id,
		title: card.title,
		count: card.count,
		add: onadd ? { label: card.addLabel ?? card.title, onadd } : undefined,
	}}
	{children}
/>
