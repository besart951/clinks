<script lang="ts" module>
	import type { KlvCategory } from '@clinks/domain/care-services';
	import type { Appointment } from '@clinks/domain/appointments';

	/** What the sheet shows of a visit: the services to record, or the client's care record. */
	export type VisitSheetTarget = {
		visit: Appointment;
		client: string;
		view: 'services' | 'care';
		timeZone?: string;
		initialCategory?: KlvCategory;
	};
</script>

<script lang="ts">
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import VisitCarePanel from '#lib/components/care-record/VisitCarePanel.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import VisitServicesPanel from './VisitServicesPanel.svelte';

	/** A visit's services or care record in a side sheet; on the phone it takes the whole width. */
	let {
		open = $bindable(false),
		target,
		returnFocus,
	}: { open?: boolean; target: VisitSheetTarget | null; returnFocus?: () => void } = $props();
	const workspace = useWorkspace();
	function time(value: string) {
		return workspace.i18n.format(new Date(value), { hour: '2-digit', minute: '2-digit', timeZone: target?.timeZone });
	}
	const descriptions = {
		services: 'ui.ws.care.sheet_text',
		care: 'ui.ws.record.sheet_text',
	} as const satisfies Record<VisitSheetTarget['view'], string>;
</script>

<Sheet.Root bind:open>
	<Sheet.Content
		onCloseAutoFocus={(event) => {
			if (!returnFocus) return;
			event.preventDefault();
			returnFocus();
		}}
		closeLabel={workspace.t('ui.ws.close')}
		class="w-full data-[side=right]:sm:max-w-md"
	>
		{#if target}
			<Sheet.Header class="border-b">
				<Sheet.Title>{target.client}</Sheet.Title>
				<Sheet.Description>
					{workspace.i18n.format(new Date(target.visit.start), {
						timeZone: target.timeZone,
						weekday: 'short',
						day: 'numeric',
						month: 'short',
					})}
					· {time(target.visit.start)}–{time(target.visit.end)}
					· {workspace.t(descriptions[target.view])}
				</Sheet.Description>
			</Sheet.Header>
			<div class="overflow-y-auto px-4 pb-6">
				{#key `${target.view}-${target.visit.id}`}
					{#if target.view === 'care' && target.visit.partyId}
						<VisitCarePanel visit={{ id: target.visit.id, partyId: target.visit.partyId }} />
					{:else}
						<VisitServicesPanel visit={target.visit} initialCategory={target.initialCategory} />
					{/if}
				{/key}
			</div>
		{/if}
	</Sheet.Content>
</Sheet.Root>
