<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { ClientMonthRow } from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Closing a client's month; a deviation needs its reason first. */
	let {
		request = $bindable(null),
		month,
		onclose,
	}: {
		request: ClientMonthRow | null;
		month: string;
		onclose: (row: ClientMonthRow, reason: string) => Promise<unknown>;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let reason = $state(''),
		error = $state(''),
		busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!request) return;
		if (request.needsReason && !reason.trim()) return void (error = workspace.t('error.ws.care.reason_required'));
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

<Dialog.Root open={request !== null} onOpenChange={(open) => !open && (request = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		{#if request}
			<form class="grid gap-4" onsubmit={submit}>
				<Dialog.Header>
					<Dialog.Title>{workspace.t('ui.ws.care.close_title', { client: request.name, month })}</Dialog.Title>
					<Dialog.Description>{workspace.t('ui.ws.care.reason_hint')}</Dialog.Description>
				</Dialog.Header>
				<FormField id="{uid}-reason" label={workspace.t('ui.ws.care.reason')} error={error || undefined}>
					<Textarea
						id="{uid}-reason"
						rows={3}
						bind:value={reason}
						aria-required={request.needsReason}
						aria-invalid={error ? true : undefined}
					/>
				</FormField>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (request = null)}>
						{workspace.t('ui.ws.cancel')}
					</Button>
					<Button type="submit" disabled={busy}>{workspace.t('ui.ws.care.close')}</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
