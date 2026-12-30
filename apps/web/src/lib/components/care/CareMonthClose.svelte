<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { ClientMonthRow } from '#lib/features/care/care-months.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Closing the months of one or several clients; those that deviate from their order need a reason first. */
	let {
		request = $bindable(null),
		month,
		onclose,
	}: {
		request: ClientMonthRow[] | null;
		month: string;
		onclose: (rows: ClientMonthRow[], reason: string) => Promise<unknown>;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let reason = $state(''),
		error = $state(''),
		busy = $state(false);
	const many = $derived((request?.length ?? 0) > 1);
	const deviating = $derived(request?.filter((row) => row.needsReason).length ?? 0);

	function cancel() {
		request = null;
		reason = '';
		error = '';
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !request?.length) return;
		if (deviating > 0 && !reason.trim()) return void (error = workspace.t('error.ws.care.reason_required'));
		busy = true;
		error = '';
		try {
			await onclose(request, reason);
			request = null;
			reason = '';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root open={request !== null} onOpenChange={(open) => !open && !busy && cancel()}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		{#if request?.length}
			<form class="grid gap-4" onsubmit={submit}>
				<Dialog.Header>
					<Dialog.Title id="{uid}-title">
						{many
							? workspace.t('ui.ws.care.close_many_title', { count: request.length, month })
							: workspace.t('ui.ws.care.close_title', { client: request[0].name, month })}
					</Dialog.Title>
					<Dialog.Description>
						{many
							? deviating > 0
								? deviating === 1
									? workspace.t('ui.ws.care.reason_one')
									: workspace.t('ui.ws.care.reason_some', { count: deviating })
								: workspace.t('ui.ws.care.close_many_text')
							: workspace.t('ui.ws.care.reason_hint')}
					</Dialog.Description>
				</Dialog.Header>
				{#if many}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (The list scrolls independently inside the dialog.) -->
					<ul
						tabindex="0"
						aria-labelledby="{uid}-title"
						class="bg-muted/40 max-h-40 overflow-y-auto rounded-lg border px-3 py-2 text-sm"
					>
						{#each request as row (row.partyId)}<li class="flex items-center justify-between gap-2 py-0.5">
								<span class="min-w-0 truncate">{row.name}</span>
								{#if row.needsReason}<span class="shrink-0 text-xs font-medium text-amber-800 dark:text-amber-300">
										{workspace.t('ui.ws.care.needs_reason')}
									</span>{/if}
							</li>{/each}
					</ul>
				{/if}
				{#if !many || deviating > 0}
					<FormField
						id="{uid}-reason"
						label={workspace.t('ui.ws.care.reason')}
						feedback={{ error: error || undefined }}
					>
						<Textarea
							id="{uid}-reason"
							rows={3}
							bind:value={reason}
							aria-required={deviating > 0}
							aria-invalid={error ? true : undefined}
						/>
					</FormField>
				{/if}
				<Dialog.Footer>
					<Button type="button" variant="outline" disabled={busy} onclick={cancel}>
						{workspace.t('ui.ws.cancel')}
					</Button>
					<Button type="submit" disabled={busy}>
						{many
							? workspace.t('ui.ws.care.close_selected_count', { count: request.length })
							: workspace.t('ui.ws.care.close')}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
