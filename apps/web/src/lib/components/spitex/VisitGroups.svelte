<script lang="ts">
	import type { PartyView } from '#lib/data/parties/directory';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import OpenVisit from './OpenVisit.svelte';
	let {
		model,
		tour,
		staff,
		actions,
	}: {
		model: PlanningModel;
		tour: TourActions;
		staff: Person[];
		actions: {
			reserve: (visit: Appointment) => void;
			showGrid: boolean;
			editClient: (client: PartyView) => void;
		};
	} = $props();
	const workspace = useWorkspace();
</script>

<ul
	class="max-h-[clamp(15rem,55dvh,32rem)] space-y-2 overflow-y-auto p-1 md:max-h-[clamp(12rem,32dvh,22rem)] @xl/board:max-h-[max(16rem,calc(100dvh-17rem))] @xl/board:overscroll-contain"
>
	{#if !model.open.length}<li class="text-muted-foreground flex items-center gap-2 text-sm">
			<CircleCheck class="text-success size-4" />{workspace.t('ui.ws.spitex.none_open')}
		</li>{/if}
	{#each model.groups as [key, visits] (key)}
		<OpenVisit
			{visits}
			{model}
			showGrid={actions.showGrid}
			tools={{
				actions: tour,
				staff,
				editClient: actions.editClient,
				reserve: actions.reserve,
			}}
		/>
	{/each}
</ul>
