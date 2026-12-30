<script lang="ts">
	import type { InsuranceField } from '@clinks/domain/client-insurance';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { href } from '#lib/navigation';
	import type { ClientSection } from '#lib/components/spitex/client-section';
	import type { ClientRow } from '#lib/features/spitex/clients.svelte';

	let {
		row,
		fields,
		open,
	}: {
		row: ClientRow;
		fields: InsuranceField[];
		open: (row: ClientRow, event: MouseEvent, section: ClientSection) => void;
	} = $props();
	const workspace = useWorkspace();
	const names = {
		insuranceNumber: 'ui.ws.field.insurance_number',
		billingMode: 'ui.ws.field.billing_mode',
		payer: 'ui.ws.link.insurer',
	} satisfies Record<InsuranceField, ProductTranslationKey>;
</script>

<span class="mt-1 flex max-w-80 items-baseline gap-2 text-xs font-normal">
	<span class="text-muted-foreground">{workspace.t('ui.ws.client_check.missing')}</span>
	<span class="flex min-w-0 flex-wrap items-center gap-x-2">
		{#each fields as key (key)}
			{@const section = key === 'payer' ? 'links' : 'insurance'}
			{@const label = workspace.t(names[key])}
			<a
				href={href(`/spitex/clients/${row.client.id}?section=${section}`)}
				aria-label={workspace.t('ui.ws.client_check.open', { label, name: row.client.name })}
				class="inline-flex min-h-6 min-w-0 items-center rounded-sm font-medium text-amber-900 underline decoration-current/40 underline-offset-2 wrap-anywhere hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-9 dark:text-amber-300"
				onclick={(event) => open(row, event, section)}
			>
				{label}
			</a>
		{/each}
	</span>
</span>
