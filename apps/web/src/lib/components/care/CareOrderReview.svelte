<script lang="ts">
	import { addDays } from '@clinks/domain/dates';
	import type { OrderReview } from '@clinks/domain/care-order-window';
	import { useWorkspace } from '#lib/workspace.svelte';
	import CareOrderStatus from './CareOrderStatus.svelte';
	let { review }: { review: OrderReview } = $props();
	const workspace = useWorkspace();
</script>

<span
	class="flex max-w-[17rem] flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-normal wrap-anywhere"
>
	<span class="basis-40"><CareOrderStatus status={review.status} /></span>
	{#if review.status.order}
		<time class="text-muted-foreground whitespace-nowrap tabular-nums" datetime={review.status.order.validUntil}>
			{workspace.t('ui.ws.care.review_end', { date: workspace.i18n.date(review.status.order.validUntil) })}
		</time>
	{/if}
	{#if review.next && review.gapDays !== null}
		{@const days = review.gapDays}
		<span class="basis-full {days ? 'font-medium text-amber-800 dark:text-amber-300' : 'text-muted-foreground'}">
			{workspace.t(
				days === 0
					? 'ui.ws.care.review_continuous'
					: days === 1
						? 'ui.ws.care.review_gap_one'
						: 'ui.ws.care.review_gap',
				{
					date: workspace.i18n.date(days === 0 ? addDays(review.status.order.validUntil, 1) : review.next.validFrom),
					days,
				},
			)}
		</span>
	{/if}
</span>
