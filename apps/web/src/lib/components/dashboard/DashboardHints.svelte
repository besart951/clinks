<script lang="ts">
	import VisitBillingHints from '#lib/components/spitex/VisitBillingHints.svelte';
	import { canReviewVisits } from '#lib/features/finance/unbilled-visits';
	import Bell from '@lucide/svelte/icons/bell';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import Flag from '@lucide/svelte/icons/flag';
	import House from '@lucide/svelte/icons/house';
	import Banknote from '@lucide/svelte/icons/banknote';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { groupHints, type DashboardHint } from '#lib/features/dashboard/hints';
	import { type DashboardData } from '#lib/features/dashboard/summary';
	import SideCard from '@clinks/ui/kit/SideCard.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { hints, billing, names }: Pick<DashboardData, 'hints' | 'billing' | 'names'> = $props();
	const workspace = useWorkspace();
	const visibleBilling = $derived(canReviewVisits(workspace.session) ? billing : null);
	const hintCount = $derived(hints.length + (visibleBilling?.size ?? 0));
	const hintIcons = { invoice: ReceiptText, task: Flag, visit: House, billing: Banknote };
	const hintGroupLabels = {
		invoice: 'ui.ws.dashboard.group_invoice',
		task: 'ui.ws.dashboard.group_task',
		visit: 'ui.ws.dashboard.group_visit',
		billing: 'ui.ws.dashboard.group_billing',
	} satisfies Record<DashboardHint['kind'], ProductTranslationKey>;
	const hintTone = {
		invoice: 'text-destructive',
		task: 'text-[var(--warning)]',
		visit: 'text-[var(--warning)]',
		billing: 'text-muted-foreground',
	};
</script>

{#if hintCount > 0}
	<SideCard card={{ icon: Bell, title: workspace.t('ui.ws.dashboard.hints'), count: hintCount }}>
		<div class="grid">
			{#each groupHints(hints) as group (group.kind)}
				{@const Icon = hintIcons[group.kind]}
				<a
					class="hover:bg-accent grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 rounded-md px-1 py-2"
					href={href(group.path)}
				>
					<Icon class="mt-0.5 size-4 {hintTone[group.kind]}" />
					<span class="grid min-w-0 text-[13px] leading-snug">
						<b class="font-semibold">{workspace.t(hintGroupLabels[group.kind], { count: group.count })}</b>
						<span class="text-muted-foreground truncate">{group.names.join(', ')}</span>
					</span>
				</a>
			{/each}
			{#if visibleBilling?.size}<VisitBillingHints billing={visibleBilling} {names} />{/if}
		</div>
	</SideCard>
{/if}
