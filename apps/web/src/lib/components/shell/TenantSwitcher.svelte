<script lang="ts">
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { navigate } from '#lib/navigation';
	import type { Industry } from '@clinks/domain/modules';
	import type { Tenant } from '@clinks/domain/tenancy';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const session = workspace.session;
	const kinds = {
		physio: 'ui.ws.shell.kind_physio',
		spitex: 'ui.ws.shell.kind_spitex',
		services: 'ui.ws.shell.kind_services',
	} as const satisfies Record<Industry, string>;
	/** «Praxis · Zürich»: what the workspace is and where, under its name. */
	const place = $derived(
		session.tenant
			? [workspace.t(kinds[session.tenant.industry]), session.tenant.address.city].filter(Boolean).join(' · ')
			: '',
	);

	async function choose(tenant: Tenant) {
		if (tenant.id === session.tenantId) return;
		const switched = await workspace.run(
			async () => {
				await session.switchTenant(tenant.id);
				return true;
			},
			{ success: 'ui.ws.shell.switched_tenant', successParams: { name: tenant.name } },
		);
		if (switched) await navigate('/dashboard');
	}
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<button
				{...props}
				type="button"
				class="hover:bg-sidebar-accent flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 text-left"
				aria-label={workspace.t('ui.workspace')}
			>
				{#if session.tenant?.logoDataUrl}
					<img src={session.tenant.logoDataUrl} alt="" class="size-8 shrink-0 rounded-lg object-cover" />
				{:else}
					<span
						class="grid size-8 shrink-0 place-items-center rounded-lg shadow-xs"
						style:background-color={session.tenant?.brandColor ?? '#18181b'}
						aria-hidden="true"
					>
						<span class="size-2 rounded-full bg-white"></span>
					</span>
				{/if}
				<span class="grid min-w-0 flex-1 leading-tight">
					<span class="truncate text-[13px] font-semibold">{session.tenant?.name}</span>
					{#if place}<span class="text-muted-foreground truncate text-[11px]">{place}</span>{/if}
				</span>
				<ChevronsUpDown class="text-muted-foreground size-3.5 shrink-0" />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="w-72 max-w-[calc(100vw-1.5rem)]">
		<DropdownMenu.Label>{workspace.t('ui.workspace_description')}</DropdownMenu.Label>
		{#each session.tenants as tenant (tenant.id)}
			<DropdownMenu.Item
				aria-current={tenant.id === session.tenantId ? 'true' : undefined}
				class="min-h-10 gap-2.5 aria-current:font-semibold pointer-coarse:min-h-11"
				onclick={() => choose(tenant)}
			>
				<span class="size-2.5 shrink-0 rounded-full" aria-hidden="true" style:background-color={tenant.brandColor}
				></span>
				<span class="min-w-0 flex-1 wrap-anywhere">{tenant.name}</span>
				{#if tenant.id === session.tenantId}<Check class="size-4 shrink-0" aria-hidden="true" />{/if}
			</DropdownMenu.Item>
		{/each}
		<DropdownMenu.Separator />
		<DropdownMenu.Item class="pointer-coarse:min-h-11" onclick={() => navigate('/onboarding')}>
			<Plus class="size-4" />{workspace.t('ui.ws.shell.new_tenant')}
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
