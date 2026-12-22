<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import type { VacationRequest } from '@clinks/domain/vacations';
	import type { VacationCommand } from '@clinks/contracts/vacations';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { Vacations } from '#lib/features/time/vacations.svelte';
	import FormField from '../common/FormField.svelte';
	let { plan, request }: { plan: Vacations; request: VacationRequest } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const label = (key: Parameters<Vacations['label']>[0]) => plan.label(key);
	let reason = $state(''),
		action = $state<'reject' | 'cancel'>(),
		conflicts = $state(0),
		busy = $state(false),
		error = $state('');
	const ref = $derived({ id: request.id, revision: request.revision });
	async function decide(cmd: VacationCommand) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			const result = await workspace.vacations(cmd);
			if (result.saved) plan.close();
			else conflicts = result.conflicts;
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
</script>

<article class="grid gap-2 py-3">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<strong class="font-medium">{plan.period(request)}</strong>
		<span class={['text-xs', request.status === 'pending' && 'rounded-md bg-amber-500/15 px-2 py-1']}>
			{label(request.status)}
		</span>
	</div>
	{#if request.note}<p class="text-muted-foreground wrap-anywhere">{request.note}</p>{/if}
	{#if request.reason}<p class="wrap-anywhere">{label('reason')} · {request.reason}</p>{/if}
	{#if conflicts}<p role="alert">{workspace.t('ui.ws.vacation.conflicts', { count: conflicts })}</p>{/if}
	{#if error}<p class="text-destructive" role="alert">{error}</p>{/if}
	{#if action}
		<FormField id={uid} label={label('reason')}>
			<Input id={uid} bind:value={reason} maxlength={500} required />
		</FormField>
		<div class="flex flex-wrap gap-2">
			<Button disabled={busy} size="sm" variant="outline" onclick={() => (action = undefined)}>{label('prev')}</Button>
			<Button
				disabled={busy || !reason.trim()}
				size="sm"
				variant="destructive"
				onclick={() => action && decide({ ...ref, action, reason })}
			>
				{label(action)}
			</Button>
		</div>
	{:else if request.status === 'pending'}
		<div class="flex flex-wrap gap-2">
			{#if plan.canApprove}
				<Button size="sm" disabled={busy} onclick={() => decide({ ...ref, action: 'approve', confirm: conflicts > 0 })}>
					{label(conflicts ? 'confirm' : 'approve')}
				</Button>
				<Button size="sm" disabled={busy} variant="outline" onclick={() => (action = 'reject')}>
					{label('reject')}
				</Button>
			{/if}
			{#if request.userId === plan.model.me}
				<Button size="sm" disabled={busy} variant="outline" onclick={() => decide({ ...ref, action: 'withdraw' })}>
					{label('withdraw')}
				</Button>
			{/if}
		</div>
	{:else if request.status === 'approved' && plan.canApprove}
		<Button size="sm" variant="outline" class="justify-self-start" onclick={() => (action = 'cancel')}>
			{label('cancel')}
		</Button>
	{/if}
</article>
