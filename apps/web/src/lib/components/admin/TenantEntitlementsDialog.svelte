<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { coreModules, moduleKeys, type ModuleKey, type PlanCode } from '@clinks/domain/modules';
	import { plans } from '@clinks/domain/plans';
	import type { Tenant } from '@clinks/domain/tenancy';
	import type { PlatformEntitlementChanges } from '#lib/data/account';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Dialog for super administrators to manage a tenant's plan, modules, trial expiry and complimentary access. */
	let {
		tenant,
		onclose,
		onsave,
	}: {
		tenant: Tenant | null;
		onclose: () => void;
		onsave: (changes: PlatformEntitlementChanges) => Promise<boolean>;
	} = $props();

	const workspace = useWorkspace();
	const optionalModules = moduleKeys.filter((module) => !coreModules.includes(module));

	let billingExempt = $state(false);
	let billingNote = $state('');
	let plan = $state<PlanCode>('business');
	let enabledModules = $state<ModuleKey[]>([]);
	let trialDate = $state('');
	let busy = $state(false);
	let initializedFor = $state<string | null>(null);

	$effect(() => {
		const current = tenant;
		if (!current) {
			initializedFor = null;
			return;
		}
		if (initializedFor === current.id) return;
		initializedFor = current.id;
		billingExempt = Boolean(current.billingExempt);
		billingNote = current.billingNote ?? '';
		plan = current.plan;
		enabledModules = [...current.enabledModules];
		trialDate = current.trialEndsAt ? current.trialEndsAt.slice(0, 10) : '';
	});

	function toggleModule(module: ModuleKey, checked: boolean) {
		enabledModules = checked
			? [...new Set([...enabledModules, module])]
			: enabledModules.filter((entry) => entry !== module);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!tenant || busy) return;
		busy = true;
		try {
			const trialEndsAt = trialDate ? `${trialDate}T23:59:59.000Z` : null;
			const ok = await onsave({
				billingExempt,
				billingNote: billingNote.trim(),
				plan,
				enabledModules: [...new Set([...coreModules, ...enabledModules])],
				trialEndsAt,
			});
			if (ok) onclose();
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root
	open={tenant !== null}
	onOpenChange={(open) => {
		if (!open) onclose();
	}}
>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
		{#if tenant}
			<Dialog.Header>
				<Dialog.Title>{workspace.t('ui.ws.admin.entitlements_title')}</Dialog.Title>
				<Dialog.Description>
					{workspace.t('ui.ws.admin.entitlements_description', { tenant: tenant.name })}
				</Dialog.Description>
			</Dialog.Header>
			<form id="tenant-entitlements-form" class="space-y-4" onsubmit={submit} novalidate>
				<div class="flex items-start justify-between gap-3 rounded-lg border p-3">
					<div class="min-w-0 space-y-0.5">
						<label for="entitlement-exempt" class="text-sm font-medium">
							{workspace.t('ui.ws.admin.billing_exempt')}
						</label>
						<p id="entitlement-exempt-hint" class="text-muted-foreground text-xs">
							{workspace.t('ui.ws.admin.billing_exempt_hint')}
						</p>
					</div>
					<Switch id="entitlement-exempt" aria-describedby="entitlement-exempt-hint" bind:checked={billingExempt} />
				</div>

				<div class="grid gap-1.5">
					<label for="entitlement-note" class="text-sm font-medium">
						{workspace.t('ui.ws.admin.billing_note')}
					</label>
					<Input id="entitlement-note" name="billingNote" maxlength={500} bind:value={billingNote} />
				</div>

				<fieldset class="space-y-2">
					<legend class="text-sm font-medium">{workspace.t('ui.ws.admin.plan')}</legend>
					<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
						{#each plans as option (option.code)}
							<label
								class="hover:bg-muted/50 has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
							>
								<input
									type="radio"
									name="plan"
									value={option.code}
									checked={plan === option.code}
									onchange={() => (plan = option.code)}
									class="accent-primary"
								/>
								<span>{workspace.t(`ui.ws.billing.plan_${option.code}`)}</span>
							</label>
						{/each}
					</div>
				</fieldset>

				<fieldset class="space-y-2">
					<legend class="text-sm font-medium">{workspace.t('ui.ws.admin.modules')}</legend>
					<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
						{#each optionalModules as module (module)}
							<label
								class="hover:bg-muted/50 flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
							>
								<span>{workspace.t(`ui.ws.module.${module}`)}</span>
								<input
									type="checkbox"
									name="enabledModules"
									value={module}
									checked={enabledModules.includes(module)}
									onchange={(event) => toggleModule(module, event.currentTarget.checked)}
									class="accent-primary size-4"
								/>
							</label>
						{/each}
					</div>
				</fieldset>

				<div class="grid gap-1.5">
					<label for="entitlement-trial" class="text-sm font-medium">
						{workspace.t('ui.ws.admin.trial_ends_at')}
					</label>
					<div class="flex flex-wrap items-center gap-2">
						<Input
							id="entitlement-trial"
							name="trialEndsAt"
							type="date"
							class="w-full flex-1 sm:w-auto"
							bind:value={trialDate}
						/>
						{#if trialDate}
							<Button type="button" variant="outline" size="sm" onclick={() => (trialDate = '')}>
								{workspace.t('ui.ws.admin.trial_clear')}
							</Button>
						{/if}
					</div>
				</div>
			</form>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={onclose}>{workspace.t('ui.ws.cancel')}</Button>
				<Button type="submit" form="tenant-entitlements-form" disabled={busy}>
					{workspace.t('ui.save')}
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
