<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import { contractAreas, scopeLabel } from '#lib/features/contracts/access';
	import type { Recipient } from '#lib/features/contracts/issue.svelte';
	import type { ContractScope } from '@clinks/domain/contracts';
	import type { PartyRole } from '@clinks/domain/party-roles';
	import ContractList from './ContractList.svelte';
	let { recipient, roles }: { recipient: Recipient; roles: PartyRole[] } = $props();
	const ws = useWorkspace();
	const areas = $derived(
		contractAreas(ws.session).filter(
			(s) =>
				s === 'general' ||
				s === 'finance' ||
				(s === 'physio' && roles.includes('patient')) ||
				(s === 'hr' && roles.includes('employee')) ||
				(s === 'spitex' && roles.includes('client')),
		),
	);
	let selected = $state<ContractScope>('general');
	const scope = $derived(areas.includes(selected) ? selected : areas[0]);
</script>

{#if areas.length > 1}<label class="mb-3 grid max-w-sm gap-1 text-sm">
		{ws.t('ui.ws.contract.scope')}
		<select
			class="min-h-11 rounded-md border bg-background px-2"
			value={scope}
			onchange={(e) => (selected = e.currentTarget.value as ContractScope)}
		>
			{#each areas as a (a)}<option value={a}>{ws.t(scopeLabel(a))}</option>{/each}
		</select>
	</label>{/if}
{#if scope}{#key scope}<ContractList filters={{ scope, partyId: recipient.id }} {recipient} />{/key}{/if}
