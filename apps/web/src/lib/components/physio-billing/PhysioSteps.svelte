<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Lock from '@lucide/svelte/icons/lock';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Check, issue, send: where a tariff invoice stands; tiers payant stops before sending. */
	let { steps }: { steps: { checked: boolean; issued: boolean; sent: boolean; payant: boolean } } = $props();
	const workspace = useWorkspace();
	const list = $derived([
		{ key: 'check', label: workspace.t('ui.ws.physio_billing.step_check'), done: steps.checked, blocked: false },
		{ key: 'issue', label: workspace.t('ui.ws.physio_billing.step_issue'), done: steps.issued, blocked: false },
		{
			key: 'send',
			label: workspace.t(steps.payant ? 'ui.ws.physio_billing.step_send_payant' : 'ui.ws.physio_billing.step_send'),
			done: steps.sent,
			blocked: steps.payant,
		},
	]);
</script>

<ol class="grid gap-2 text-sm" aria-label={workspace.t('ui.ws.physio_billing.steps')}>
	{#each list as step, index (step.key)}
		<li class="flex items-center gap-2.5">
			<span
				class="grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium {step.done
					? 'border-emerald-600 bg-emerald-600 text-white'
					: step.blocked
						? 'bg-muted text-muted-foreground'
						: ''}"
				aria-hidden="true"
			>
				{#if step.done}<Check class="size-3.5" />{:else if step.blocked}<Lock class="size-3" />{:else}{index + 1}{/if}
			</span>
			<span class={step.blocked ? 'text-muted-foreground' : ''}>{step.label}</span>
			<span class="sr-only">
				{workspace.t(
					step.done
						? 'ui.ws.physio_billing.step_done'
						: step.blocked
							? 'ui.ws.physio_billing.step_blocked'
							: 'ui.ws.physio_billing.step_open',
				)}
			</span>
		</li>
	{/each}
</ol>
