<script lang="ts">
	import type { GuestSigning } from '#lib/features/contracts/guest-signing.svelte';
	import type { ContractDocumentNode } from '@clinks/domain/contracts';
	import GuestField from './GuestField.svelte';
	let { model: m }: { model: GuestSigning } = $props();
	const tag: Record<string, string> = {
		paragraph: 'div',
		bulletList: 'ul',
		orderedList: 'ol',
		listItem: 'li',
		table: 'table',
		tableRow: 'tr',
		tableHeader: 'th',
		tableCell: 'td',
	};
	function embedded(node: ContractDocumentNode | undefined | null, ids = new Set<string>()): Set<string> {
		if (node?.type === 'contractField') ids.add(String(node.attrs?.id));
		for (const c of node?.content ?? []) embedded(c, ids);
		return ids;
	}
	const present = $derived(embedded(m.ready?.documentJson));
</script>

{#snippet children(node: ContractDocumentNode)}
	{#each node.content ?? [] as child, i (i)}{@render render(child)}{/each}
{/snippet}
{#snippet render(node: ContractDocumentNode)}
	{#if node.type === 'text'}<span
			style:font-weight={node.marks?.some((v) => v.type === 'bold') ? 700 : undefined}
			style:font-style={node.marks?.some((v) => v.type === 'italic') ? 'italic' : undefined}
			style:text-decoration={node.marks?.some((v) => v.type === 'underline') ? 'underline' : undefined}
		>
			{node.text}
		</span>
	{:else if node.type === 'contractField'}{@const field = m.ready?.fields.find(
			(f) => f.id === node.attrs?.id,
		)}{#if field}<GuestField model={m} {field} />{/if}
	{:else if node.type === 'horizontalRule' || node.type === 'pageBreak'}<hr />
	{:else if node.type === 'hardBreak'}<br />
	{:else if node.type === 'heading'}<svelte:element
			this={'h' + Math.min(4, Math.max(2, Number(node.attrs?.level ?? 1) + 1))}
		>
			{@render children(node)}
		</svelte:element>
	{:else if tag[node.type]}<svelte:element
			this={tag[node.type]}
			style:text-align={['left', 'center', 'right'].includes(String(node.attrs?.textAlign))
				? String(node.attrs?.textAlign)
				: undefined}
		>
			{@render children(node)}
		</svelte:element>
	{:else}{@render children(node)}{/if}
{/snippet}
<article class="sign-paper">
	{#if m.ready?.documentJson}{@render render(m.ready.documentJson)}{/if}
	{#each m.ready?.fields.filter((f) => !present.has(f.id)) ?? [] as field (field.id)}<GuestField
			model={m}
			{field}
		/>{/each}
</article>
