<script lang="ts">
	import Choice from '#lib/components/common/Choice.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { contractAreas, scopeLabel } from '#lib/features/contracts/access';
	import type { Recipient } from '#lib/features/contracts/issue.svelte';
	import type { ContractScope } from '@clinks/domain/contracts';
	import type { PartyRole } from '@clinks/domain/party-roles';
	import ContractList from './ContractList.svelte';
	let { recipient, roles }: { recipient: Recipient; roles: PartyRole[] } = $props();
	const workspace = useWorkspace();
	const areas = $derived(
		contractAreas(workspace.session).filter(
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
		{workspace.t('ui.ws.contract.scope')}
		<Choice
			field={{ label: workspace.t('ui.ws.contract.scope') }}
			value={scope}
			options={areas.map((a) => ({ value: a, label: workspace.t(scopeLabel(a)) }))}
			onchange={(value) => (selected = areas.find((a) => a === value) ?? selected)}
		/>
	</label>{/if}
{#if scope}{#key scope}<ContractList filters={{ scope, partyId: recipient.id }} {recipient} />{/key}{/if}
