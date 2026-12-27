<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import * as Card from '@clinks/ui/components/ui/card';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import { plans, priceFor } from '@clinks/domain/plans';
	import type { ModuleKey } from '@clinks/domain/modules';
	import type { BillingModel } from '#lib/features/settings/settings.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * The plans side by side, opened from «Abo wechseln». A higher plan is the primary choice; a lower one is a quiet
	 * «Wechseln», so a downgrade is never the loudest button. `highlight` marks a module someone came to book.
	 */
	let { model, seats, highlight }: { model: BillingModel; seats: number; highlight: ModuleKey | null } = $props();
	const workspace = useWorkspace();
	const tenant = $derived(workspace.session.tenant!);
	const rank = $derived(plans.findIndex((plan) => plan.code === tenant.plan));
</script>

<div class="grid gap-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="font-semibold">{workspace.t('ui.ws.billing.plans')}</h2>
		<Tabs.Root class="max-w-full" bind:value={model.cycle}>
			<Tabs.List class="mobile-segments max-md:flex-wrap max-md:w-full max-w-full group-data-horizontal/tabs:h-auto">
				<Tabs.Trigger value="monthly">{workspace.t('ui.ws.billing.monthly')}</Tabs.Trigger><Tabs.Trigger
					value="yearly"
					class="whitespace-normal sm:whitespace-nowrap"
				>
					{workspace.t('ui.ws.billing.yearly')}
				</Tabs.Trigger>
			</Tabs.List>
		</Tabs.Root>
	</div>
	<div class="grid gap-4 lg:grid-cols-3">
		{#each plans as plan, index (plan.code)}
			{@const current = tenant.plan === plan.code}
			<Card.Root class="flex flex-col {current ? 'border-foreground ring-foreground ring-1' : ''}">
				<Card.Header>
					<Card.Title>{workspace.t(`ui.ws.billing.plan_${plan.code}`)}</Card.Title>
					<Card.Description>{workspace.t(`ui.ws.billing.plan_${plan.code}_text`)}</Card.Description>
				</Card.Header>
				<!-- The cards share a row: the button sits at the bottom, level with its neighbours. -->
				<Card.Content class="flex flex-1 flex-col gap-4">
					<p>
						<span class="text-2xl font-semibold">{workspace.i18n.money(priceFor(plan, seats, model.cycle))}</span>
						<span class="text-muted-foreground text-sm">
							{workspace.t(model.cycle === 'yearly' ? 'ui.ws.billing.per_year' : 'ui.ws.billing.per_month')}
						</span>
					</p>
					<p class="text-muted-foreground text-xs">
						{workspace.t('ui.ws.billing.price_detail', {
							price: workspace.i18n.money(plan.monthlyPricePerSeat),
							seats: plan.includedSeats,
						})}
					</p>
					<ul class="space-y-1 text-sm">
						{#each plan.modules as module (module)}<li
								class="flex items-center gap-2 {module === highlight ? 'font-semibold' : ''}"
							>
								<Check class="size-4 text-emerald-600" />{workspace.t(`ui.ws.module.${module}`)}
							</li>{/each}
					</ul>
					<div class="mt-auto">
						{#if current && (model.hostedBilling || tenant.billingCycle !== model.cycle)}<Button
								class="w-full"
								variant="outline"
								disabled={model.busy}
								onclick={() => model.choosePlan(plan.code)}
							>
								{workspace.t('ui.ws.billing.switch_cycle')}
							</Button>{:else if current}<p class="text-muted-foreground text-center text-sm">
								{workspace.t('ui.ws.billing.current_plan')}
							</p>{:else}<Button
								class="w-full"
								variant={index > rank ? 'default' : 'outline'}
								disabled={model.busy}
								onclick={() => model.choosePlan(plan.code)}
							>
								{workspace.t(index > rank ? 'ui.ws.billing.upgrade' : 'ui.ws.billing.downgrade', {
									plan: workspace.t(`ui.ws.billing.plan_${plan.code}`),
								})}
							</Button>{/if}
					</div>
				</Card.Content>
			</Card.Root>
		{/each}
	</div>
</div>
