<script lang="ts">
	import { renewalDays, type OrderWindow } from '@clinks/domain/care-order-window';
	import { useWorkspace } from '#lib/workspace.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';

	let { status }: { status: OrderWindow } = $props();
	const workspace = useWorkspace();
</script>

{#if status.kind === 'active'}
	<StatusBadge
		tone={status.days <= renewalDays ? 'warning' : null}
		label={status.days === 0
			? workspace.t('ui.ws.care.order_last_day')
			: status.days === 1
				? workspace.t('ui.ws.care.order_one_day')
				: workspace.t('ui.ws.care.order_days', { days: status.days })}
	/>
{:else if status.kind === 'upcoming'}
	<StatusBadge
		tone="info"
		label={workspace.t('ui.ws.care.order_future', { date: workspace.i18n.date(status.order.validFrom) })}
	/>
{:else if status.kind === 'expired'}
	<StatusBadge tone="danger" label={workspace.t('ui.ws.care.order_expired')} />
{:else}
	<span class="text-muted-foreground text-[13px]">{workspace.t('ui.ws.care.order_none')}</span>
{/if}
