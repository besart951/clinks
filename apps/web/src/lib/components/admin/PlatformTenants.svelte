<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import UserCog from '@lucide/svelte/icons/user-cog';
	import Building from '@lucide/svelte/icons/building';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import ProvisionTenantDialog from '#lib/components/admin/ProvisionTenantDialog.svelte';
	import TenantEntitlementsDialog from '#lib/components/admin/TenantEntitlementsDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import ResponsiveTable, { type Column } from '#lib/components/common/ResponsiveTable.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import type { PlatformBackoffice, TenantOverview } from '#lib/data/account';
	import type { Tenant } from '@clinks/domain/tenancy';
	import { AdminModel, featureFlags } from '#lib/features/admin/admin.svelte';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Every workspace of the platform with its usage, feature flags and support access. */
	let { platform }: { platform: PlatformBackoffice } = $props();

	const workspace = useWorkspace();
	// The backoffice belongs to the backend and never changes while the page is open.
	const model = new AdminModel(
		workspace,
		untrack(() => platform),
	);
	onMount(() => model.resource.connect());

	let confirm = $state<ConfirmRequest | null>(null);
	let editing = $state<Tenant | null>(null);
	let provisioning = $state(false);
	const usageFields = [
		{ label: 'ui.ws.settings.team', key: 'members' },
		{ label: 'ui.ws.module.contacts', key: 'contacts' },
		{ label: 'ui.ws.command.group_invoices', key: 'invoices' },
	] as const;
	const columns = $derived<Column<TenantOverview>[]>([
		{ id: 'tenant', label: workspace.t('ui.tenant_name'), kind: 'primary', cell: tenant },
		{ id: 'usage', label: workspace.t('ui.ws.admin.usage'), kind: 'warning', cell: usage },
		{ id: 'flags', label: workspace.t('ui.ws.admin.features'), kind: 'warning', cell: flags },
		{ id: 'support', label: workspace.t('ui.action'), kind: 'warning', cell: support, align: 'end' },
	]);
	function requestSupport(row: TenantOverview) {
		confirm = {
			title: workspace.t('ui.ws.admin.impersonate'),
			description: workspace.t('ui.ws.admin.support_confirm', { tenant: row.tenant.name }),
			confirmLabel: workspace.t('ui.ws.admin.impersonate'),
			onConfirm: async () => {
				if (await model.impersonate(row.tenant.id)) await navigate('/dashboard');
			},
		};
	}
</script>

{#snippet tenant(row: TenantOverview)}
	<div class="grid gap-1 [overflow-wrap:anywhere]">
		<span class="flex flex-wrap items-center gap-2 font-semibold">
			<span class="size-2.5 shrink-0 rounded-full" style:background-color={row.tenant.brandColor}></span>{row.tenant
				.name}
			{#if row.tenant.billingExempt}<Badge variant="secondary">{workspace.t('ui.ws.billing.exempt_badge')}</Badge>{/if}
		</span>
		<span class="text-muted-foreground text-xs">
			{workspace.t(`ui.ws.billing.plan_${row.tenant.plan}`)} · {workspace.i18n.date(row.tenant.createdAt)}
		</span>
		{#if row.tenant.billingNote}<span class="text-muted-foreground text-xs">{row.tenant.billingNote}</span>{/if}
		{#if row.tenant.trialEndsAt}<span class="text-muted-foreground text-xs">
				{workspace.t('ui.ws.admin.trial_until', { date: workspace.i18n.date(row.tenant.trialEndsAt) })}
			</span>{/if}
	</div>
{/snippet}
{#snippet usage(row: TenantOverview)}
	<dl class="flex flex-wrap justify-between gap-2 gap-x-1 py-1 text-xs tabular-nums sm:grid sm:grid-cols-1">
		{#each usageFields as stat (stat.key)}
			<div class="flex min-w-0 flex-col justify-between gap-x-2 sm:flex-row sm:flex-wrap">
				<dt class="text-muted-foreground [overflow-wrap:anywhere]">{workspace.t(stat.label)}</dt>
				<dd class="font-medium">{row[stat.key]}</dd>
			</div>
		{/each}
	</dl>
{/snippet}
{#snippet flags(row: TenantOverview)}
	<div class="grid gap-1 py-1 max-md:divide-y max-md:gap-0">
		{#each featureFlags as flag (flag)}
			<div class="touch-target flex min-h-6 items-center justify-between gap-2 text-xs max-md:pe-3 max-md:text-sm">
				<span>{workspace.t(`ui.ws.admin.flag_${flag}`)}</span>
				<Switch
					checked={row.tenant.featureFlags.includes(flag)}
					onCheckedChange={(checked) => model.setFlag(row.tenant.id, flag, checked)}
					aria-label={workspace.t(`ui.ws.admin.flag_${flag}`) + ' · ' + row.tenant.name}
				/>
			</div>
		{/each}
	</div>
{/snippet}
{#snippet support(row: TenantOverview)}
	<div class="flex flex-wrap justify-end gap-2">
		<Button variant="outline" size="sm" class="max-sm:w-full" onclick={() => (editing = row.tenant)}>
			<SlidersHorizontal class="size-4" />{workspace.t('ui.ws.admin.entitlements_action')}
		</Button>
		{#if model.canImpersonate}
			<Button variant="outline" size="sm" class="max-sm:w-full" onclick={() => requestSupport(row)}>
				<UserCog class="size-4" />{workspace.t('ui.ws.admin.impersonate')}
			</Button>
		{/if}
	</div>
{/snippet}
<section class="bg-card grid min-w-0 gap-3 rounded-[var(--detail-radius)] border p-3">
	<header class="flex flex-wrap items-center justify-between gap-2">
		<h2 class="flex items-center gap-2 text-sm font-semibold">
			<Building class="size-4" aria-hidden="true" />{workspace.t('ui.tenants')}
		</h2>
		<div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
			<SearchInput bind:value={model.search} label={workspace.t('ui.ws.admin.search')} class="w-full sm:w-72" />
			<Button size="sm" class="max-sm:w-full" onclick={() => (provisioning = true)}>
				<Plus class="size-4" aria-hidden="true" />{workspace.t('ui.ws.admin.provision_action')}
			</Button>
		</div>
	</header>
	<AsyncView resource={model.resource}>
		{#if model.rows.length}
			<ResponsiveTable
				rows={model.rows}
				definition={{ key: (row) => row.tenant.id, columns, label: workspace.t('ui.tenants') }}
			/>
		{:else}<p role="status" class="text-muted-foreground text-sm">{workspace.t('ui.ws.command.empty')}</p>{/if}
	</AsyncView>
</section>
<ConfirmDialog bind:request={confirm} />
<TenantEntitlementsDialog
	tenant={editing}
	onclose={() => (editing = null)}
	onsave={(changes) => (editing ? model.updateEntitlements(editing.id, changes) : Promise.resolve(false))}
/>
<ProvisionTenantDialog
	open={provisioning}
	onclose={() => (provisioning = false)}
	oncreate={(input) => model.createTenant(input)}
/>
