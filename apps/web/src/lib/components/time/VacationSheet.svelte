<script lang="ts">
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { Vacations } from '#lib/features/time/vacations.svelte';
	import VacationForm from './VacationForm.svelte';
	import VacationDecision from './VacationDecision.svelte';
	import TimeAccountForm from './TimeAccountForm.svelte';
	let { plan }: { plan: Vacations } = $props();
	const workspace = useWorkspace();
	const row = $derived(plan.current);
	const label = (key: Parameters<Vacations['label']>[0]) => plan.label(key);
</script>

<Sheet.Root
	open={!!row}
	onOpenChange={(open) => {
		if (!open) plan.close();
	}}
>
	<Sheet.Content class="w-full data-[side=right]:sm:max-w-lg" closeLabel={workspace.t('ui.ws.close')}>
		{#if row}
			<Sheet.Header class="border-b pe-12">
				<Sheet.Title class="wrap-anywhere">
					{plan.creating ? label(plan.canApprove ? 'new' : 'request') : row.name}
				</Sheet.Title>
				<Sheet.Description>
					{row.name} · {plan.year} · {label('left')}
					{workspace.t('ui.ws.time.acc_days', { days: workspace.i18n.number(row.left) })}
				</Sheet.Description>
			</Sheet.Header>
			<div class="grid min-h-0 grid-cols-1 content-start gap-5 overflow-y-auto overscroll-contain px-5 pb-8 text-sm">
				{#if plan.creating}
					<VacationForm {plan} />
				{:else}
					<Button class="justify-self-start" onclick={() => (plan.creating = true)}>
						{label(plan.canApprove ? 'new' : 'request')}
					</Button>
					{#if plan.canApprove}
						{@const person = row.id}
						{@const previous = plan.year - 1}
						<details class="rounded-xl border p-3">
							<summary class="cursor-pointer font-medium">{label('account')} · {plan.year}</summary>
							<div class="pt-4">
								<TimeAccountForm
									initial={plan.accounts.defaults(person, plan.year)}
									transfer={plan.model.accountOf(person, previous)
										? { year: previous, days: plan.account(person, previous).left }
										: undefined}
									onsave={async (input) => {
										await plan.accounts.saveAccount(person, input, plan.year);
										plan.close();
									}}
								/>
							</div>
						</details>
					{/if}
					<section>
						<h3 class="mb-2 font-semibold">{label('history')}</h3>
						<div class="divide-y">
							{#each row.requests as request (request.id)}
								<VacationDecision {plan} {request} />
							{/each}
							{#each row.legacy as day (day.id)}
								<p class="py-3">
									{workspace.i18n.date(day.date)} · {label(day.half ? 'half' : 'full')} · {label('legacy')}
								</p>
							{/each}
							{#if !row.requests.length && !row.legacy.length}<p class="text-muted-foreground">{label('none')}</p>{/if}
						</div>
					</section>
				{/if}
			</div>
		{/if}
	</Sheet.Content>
</Sheet.Root>
