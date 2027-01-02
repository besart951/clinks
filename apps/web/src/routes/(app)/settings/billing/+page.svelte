<script lang="ts">
	import Layers from '@lucide/svelte/icons/layers';
	import Boxes from '@lucide/svelte/icons/boxes';
	import Receipt from '@lucide/svelte/icons/receipt';

	import DangerZone from '#lib/components/common/DangerZone.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import CreditCard from '@lucide/svelte/icons/credit-card';
	import * as Card from '@clinks/ui/components/ui/card';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import { BillingModel } from '#lib/features/settings/billing.svelte';
	import { planFor, planIncludes, plans, priceFor } from '@clinks/domain/plans';
	import PlanComparison from '#lib/components/settings/PlanComparison.svelte';
	import { coreModules, moduleKeys, type ModuleKey } from '@clinks/domain/modules';
	import { routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new BillingModel(workspace);
	const tenant = $derived(workspace.session.tenant!);
	const highlight = routeQuery(page.url).get('module') as ModuleKey | null;
	let cardOpen = $state(false);
	/** Someone sent here to book a module sees the plans at once. */
	let comparing = $state(highlight !== null);
	const currentPlan = $derived(planFor(tenant.plan));
	let confirm = $state<ConfirmRequest | null>(null);
	let memberCount = $state(1);
	onMount(() => {
		void workspace.account
			.members()
			.then((data) => (memberCount = data.members.filter((member) => member.membership.status === 'active').length))
			.catch(() => undefined);
		if (!model.hostedBilling) return model.history.connect();
	});

	async function saveCard(event: SubmitEvent) {
		event.preventDefault();
		if (await model.savePaymentMethod()) cardOpen = false;
	}

	function askCancel() {
		confirm = {
			title: workspace.t('ui.ws.billing.cancel_title'),
			description: workspace.t('ui.ws.billing.cancel_text'),
			confirmLabel: workspace.t('ui.ws.billing.cancel'),
			destructive: true,
			onConfirm: () => model.cancel(),
		};
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.billing')} · CLinks</title></svelte:head>

<ModuleGate permission="billing.manage">
	<PageHeader title={workspace.t('ui.ws.settings.billing')} />
	{#if highlight}<p class="mb-4 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-sm">
			{workspace.t('ui.ws.billing.highlight', { module: workspace.t(`ui.ws.module.${highlight}`) })}
		</p>{/if}

	<!-- The current plan first, compact; the comparison opens on request (or when someone came to book a module). -->
	<Card.Root class="mb-3 rounded-[var(--detail-radius)] border ring-0" size="sm">
		<Card.Header>
			<Card.Title>
				<h2 class="flex min-w-0 flex-wrap items-center gap-2 text-[length:var(--detail-title)] font-semibold">
					<Layers class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.billing.your_plan')}
					{#if tenant.billingExempt}<Badge variant="secondary">{workspace.t('ui.ws.billing.exempt_badge')}</Badge>{/if}
				</h2>
			</Card.Title>
			<Card.Description>
				{#if tenant.billingExempt}
					{workspace.t(`ui.ws.billing.plan_${currentPlan.code}`)} · {workspace.t('ui.ws.billing.exempt_badge')}
				{:else}
					{workspace.t('ui.ws.billing.your_plan_text', {
						plan: workspace.t(`ui.ws.billing.plan_${currentPlan.code}`),
						price: workspace.i18n.money(priceFor(currentPlan, memberCount, tenant.billingCycle)),
						cycle: workspace.t(tenant.billingCycle === 'yearly' ? 'ui.ws.billing.per_year' : 'ui.ws.billing.per_month'),
					})}
				{/if}
			</Card.Description>
			{#if !tenant.billingExempt}
				<Card.Action>
					<Button
						variant="outline"
						aria-expanded={comparing}
						aria-controls="plan-comparison"
						onclick={() => (comparing = !comparing)}
					>
						{workspace.t(comparing ? 'ui.ws.billing.hide_plans' : 'ui.ws.billing.change_plan')}
					</Button>
				</Card.Action>
			{/if}
		</Card.Header>
		<Card.Content class="grid gap-1 text-sm">
			<p>{currentPlan.modules.map((module) => workspace.t(`ui.ws.module.${module}`)).join(' · ')}</p>
			{#if tenant.billingExempt}
				<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.billing.exempt_text')}</p>
				{#if tenant.billingNote}
					<p class="text-muted-foreground text-xs">
						{workspace.t('ui.ws.billing.exempt_note_label')}: {tenant.billingNote}
					</p>
				{/if}
			{:else}
				<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.billing.text', { seats: memberCount })}</p>
				{#if tenant.cancelledAt}<p class="font-medium text-amber-800 dark:text-amber-300">
						{workspace.t('ui.ws.billing.cancelled_state')}
					</p>{/if}
			{/if}
		</Card.Content>
	</Card.Root>
	{#if !tenant.billingExempt}
		<div id="plan-comparison" class="mb-3" hidden={!comparing}>
			<PlanComparison {model} seats={memberCount} {highlight} />
		</div>
	{/if}

	{#if tenant.billingExempt}
		<!-- Complimentary workspace: no Stripe checkout, card form or billing portal. -->
	{:else if model.hostedBilling}<Button variant="outline" disabled={model.busy} onclick={() => model.openBilling()}>
			{workspace.t('ui.ws.billing.portal')}
		</Button>{:else}
		<div class="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
			<Card.Root size="sm" class="rounded-[var(--detail-radius)] border ring-0">
				<Card.Header>
					<Card.Title>
						<h2 class="flex min-w-0 items-center gap-2 text-[length:var(--detail-title)] font-semibold">
							<Boxes class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.billing.modules')}
						</h2>
					</Card.Title><Card.Description>
						{workspace.t('ui.ws.billing.modules_text')}
					</Card.Description>
				</Card.Header>
				<Card.Content>
					<ul class="space-y-2 max-md:space-y-0 max-md:divide-y">
						{#each moduleKeys.filter((module) => !coreModules.includes(module)) as module (module)}
							{@const included = planIncludes(tenant.plan, module)}
							{@const lowest = plans.find((plan) => plan.modules.includes(module))}
							<li
								class="touch-target flex items-center justify-between gap-3 text-sm max-md:pe-3 {module === highlight
									? 'bg-sky-500/10 -mx-2 rounded-md px-2 py-1'
									: ''}"
							>
								<label
									for="mod-{module}"
									class="min-w-0 flex-1 max-md:min-h-11 max-md:content-center max-md:py-1.5 max-md:wrap-anywhere"
								>
									<span id="mod-{module}-label">{workspace.t(`ui.ws.module.${module}`)}</span>
									<span id="mod-{module}-hint" class="text-muted-foreground block text-xs">
										{#if !included}{workspace.t('ui.ws.billing.module_in_plan', {
												plan: workspace.t(`ui.ws.billing.plan_${lowest?.code ?? 'business'}`),
											})}{:else if !tenant.enabledModules.includes(module)}{workspace.t(
												'ui.ws.billing.module_off',
											)}{/if}
									</span>
								</label>
								{#if !included}<Button
										variant="ghost"
										size="sm"
										class="touch-target"
										onclick={() => (comparing = true)}
									>
										{workspace.t('ui.ws.billing.change_plan')}
									</Button>{/if}
								<Switch
									id="mod-{module}"
									aria-labelledby="mod-{module}-label"
									aria-describedby="mod-{module}-hint"
									checked={tenant.enabledModules.includes(module) && included}
									disabled={!included || model.busy}
									onCheckedChange={(checked) => model.toggleModule(module, checked)}
								/>
							</li>
						{/each}
					</ul>
				</Card.Content>
			</Card.Root>
			<div class="space-y-3">
				<Card.Root size="sm" class="rounded-[var(--detail-radius)] border ring-0">
					<Card.Header>
						<Card.Title>
							<h2 class="flex min-w-0 items-center gap-2 text-[length:var(--detail-title)] font-semibold">
								<CreditCard class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.billing.payment_method')}
							</h2>
						</Card.Title>
					</Card.Header>
					<Card.Content class="flex flex-wrap items-center gap-3">
						<p class="flex-1 text-sm">
							{tenant.paymentMethod
								? workspace.t('ui.ws.billing.card', {
										brand: tenant.paymentMethod.brand,
										last: tenant.paymentMethod.last4,
										expires: tenant.paymentMethod.expires,
									})
								: workspace.t('ui.ws.billing.no_card')}
						</p>
						<Button variant="outline" size="sm" class="touch-target" onclick={() => (cardOpen = true)}>
							{tenant.paymentMethod ? workspace.t('ui.ws.edit') : workspace.t('ui.ws.billing.add_card')}
						</Button>
					</Card.Content>
				</Card.Root>
				<Card.Root size="sm" class="rounded-[var(--detail-radius)] border ring-0">
					<Card.Header>
						<Card.Title>
							<h2 class="flex min-w-0 items-center gap-2 text-[length:var(--detail-title)] font-semibold">
								<Receipt class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.billing.history')}
							</h2>
						</Card.Title>
					</Card.Header>
					<Card.Content>
						<ul class="@container divide-y text-sm">
							{#each model.history.data ?? [] as invoice (invoice.number)}
								<li
									class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2.5 @min-[25rem]:grid-cols-[minmax(0,1fr)_5rem_minmax(6rem,auto)_4rem] @min-[25rem]:py-2"
								>
									<span class="font-medium wrap-anywhere">{invoice.number}</span>
									<span
										class="text-muted-foreground col-start-1 row-start-2 text-xs tabular-nums @min-[25rem]:col-start-auto @min-[25rem]:row-start-auto @min-[25rem]:text-sm"
									>
										{workspace.i18n.date(invoice.date)}
									</span>
									<span class="justify-self-end whitespace-nowrap tabular-nums">
										{workspace.i18n.money(invoice.amount)}
									</span>
									<span class="justify-self-end">
										<StatusBadge
											tone={invoice.status === 'paid' ? null : 'info'}
											label={workspace.t(`ui.ws.invoice.status.${invoice.status}`)}
										/>
									</span>
								</li>
							{/each}
						</ul>
					</Card.Content>
				</Card.Root>
				{#if tenant.cancelledAt}<div class="flex justify-end">
						<Button onclick={() => model.resume()}>{workspace.t('ui.ws.billing.resume')}</Button>
					</div>{:else}<DangerZone
						zone={{
							title: workspace.t('ui.ws.billing.cancel'),
							description: workspace.t('ui.ws.billing.cancel_text'),
							action: workspace.t('ui.ws.billing.cancel'),
						}}
						onaction={askCancel}
					/>{/if}
			</div>
		</div>
	{/if}
</ModuleGate>

<Dialog.Root bind:open={cardOpen}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-sm">
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.billing.payment_method')}</Dialog.Title><Dialog.Description>
				{workspace.t('ui.ws.billing.card_hint')}
			</Dialog.Description>
		</Dialog.Header>
		<form id="card-form" class="space-y-3" onsubmit={saveCard} novalidate>
			<FormField
				id="card-number"
				label={workspace.t('ui.ws.billing.card_number')}
				feedback={{ error: model.fields.number }}
			>
				<Input
					id="card-number"
					inputmode="numeric"
					autocomplete="off"
					bind:value={model.cardNumber}
					placeholder="4242 4242 4242 4242"
				/>
			</FormField>
			<FormField
				id="card-expires"
				label={workspace.t('ui.ws.billing.card_expires')}
				feedback={{ error: model.fields.expires }}
			>
				<Input id="card-expires" autocomplete="off" bind:value={model.cardExpires} placeholder="08/28" />
			</FormField>
		</form>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (cardOpen = false)}>{workspace.t('ui.ws.cancel')}</Button><Button
				type="submit"
				form="card-form"
				disabled={model.busy}
			>
				{workspace.t('ui.save')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
<ConfirmDialog bind:request={confirm} />
