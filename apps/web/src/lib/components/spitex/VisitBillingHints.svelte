<script lang="ts">
	import { visitReviewPath } from '#lib/features/finance/unbilled-visits';
	import Banknote from '@lucide/svelte/icons/banknote';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { appointmentPath, headingOf } from '#lib/features/calendar/appointment-heading';
	import type { DashboardData } from '#lib/features/dashboard/dashboard.svelte';
	import { visitCount } from '#lib/features/spitex/load';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { billing, names }: Pick<DashboardData, 'billing' | 'names'> = $props();
	const workspace = useWorkspace();
</script>

{#each billing as [id, visits] (id)}
	{@const name = names.get(id) || workspace.t('ui.ws.spitex.report.col.client')}
	<details class="group min-w-0 text-[13px]">
		<summary
			class="hover:bg-accent grid cursor-pointer list-none grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-2 rounded-md px-1 py-2 leading-snug"
		>
			<Banknote aria-hidden="true" class="text-muted-foreground mt-0.5 size-4" />
			<span class="grid wrap-anywhere">
				<b class="font-semibold">{name}</b>
				<span class="text-muted-foreground">
					{workspace.t('ui.ws.dashboard.visits_to_bill', { visits: visitCount(workspace, visits.length) })}
				</span>
			</span>
			<ChevronDown aria-hidden="true" class="text-muted-foreground size-4 self-center group-open:rotate-180" />
		</summary>
		<a
			class="text-primary ms-3 inline-flex min-h-11 items-center px-3 font-medium hover:underline"
			href={href(visitReviewPath(id))}
		>
			{workspace.t('ui.ws.visit_billing.review')}
		</a>
		<ul class="ms-3 border-s ps-3">
			{#each visits as visit (visit.id)}
				<li>
					<a
						class="hover:bg-accent grid min-h-11 content-center rounded-md px-1 py-1.5 wrap-anywhere"
						href={href(appointmentPath(visit))}
					>
						<span class="sr-only">{name}</span>
						<span class="font-medium tabular-nums">{workspace.i18n.dateTime(visit.start)}</span>
						<span class="text-muted-foreground">{headingOf(workspace, visit, name).detail}</span>
					</a>
				</li>
			{/each}
		</ul>
	</details>
{/each}
