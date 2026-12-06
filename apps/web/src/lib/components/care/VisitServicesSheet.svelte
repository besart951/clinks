<script lang="ts">
	import { toCalendarDate } from '@clinks/domain/dates';
	import type { Appointment } from '@clinks/domain/types';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { useWorkspace } from '#lib/workspace.svelte';
	import VisitServicesPanel from './VisitServicesPanel.svelte';

	/** The services of a visit in a side sheet; on the phone it takes the whole width. */
	let { open = $bindable(false), target }: { open?: boolean; target: { visit: Appointment; client: string } | null } =
		$props();
	const workspace = useWorkspace();
</script>

<Sheet.Root bind:open>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full data-[side=right]:sm:max-w-md">
		{#if target}
			<Sheet.Header class="border-b">
				<Sheet.Title>{target.client}</Sheet.Title>
				<Sheet.Description>
					{workspace.i18n.format(toCalendarDate(target.visit.start), {
						weekday: 'short',
						day: 'numeric',
						month: 'short',
					})}
					· {workspace.i18n.time(target.visit.start)}–{workspace.i18n.time(target.visit.end)}
					· {workspace.t('ui.ws.care.sheet_text')}
				</Sheet.Description>
			</Sheet.Header>
			<div class="overflow-y-auto px-4 pb-6">
				{#key target.visit.id}<VisitServicesPanel visit={target.visit} />{/key}
			</div>
		{/if}
	</Sheet.Content>
</Sheet.Root>
