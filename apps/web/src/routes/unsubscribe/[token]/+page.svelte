<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import MessageSquareText from '@lucide/svelte/icons/message-square-text';

	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import MailX from '@lucide/svelte/icons/mail-x';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import { UnsubscribeModel } from '#lib/features/newsletter/unsubscribe.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	// Opening the link changes nothing (link scanners open them too); the button unsubscribes.
	const workspace = useWorkspace();
	const model = new UnsubscribeModel(workspace, page.params.token ?? '');
	onMount(() => void model.load());

	function sendReason(event: SubmitEvent) {
		event.preventDefault();
		void model.sendReason();
	}
</script>

<PublicCard
	icon={model.inactive ? Link2Off : model.view?.done ? CircleCheck : MailX}
	title={!model.view || model.inactive
		? workspace.t('mail.newsletter.unsubscribe')
		: model.view.done
			? workspace.t('ui.ws.unsubscribe.done_title')
			: workspace.t('ui.ws.unsubscribe.title', { tenant: model.view.tenantName })}
>
	{#if model.error}<Alert.Root variant="destructive">
			<Alert.Description>{model.error}</Alert.Description>
		</Alert.Root>{/if}
	{#if model.inactive}
		<div class="space-y-2 text-sm" role="alert">
			<p class="font-semibold">{workspace.t('ui.ws.newsletter_public.inactive_unsubscribe')}</p>
			<p class="text-muted-foreground">{workspace.t('ui.ws.newsletter_public.unsubscribe_help')}</p>
		</div>
	{:else if model.fatal}
		<Alert.Root variant="destructive"><Alert.Description>{model.fatal}</Alert.Description></Alert.Root>
	{:else if !model.view}
		<SkeletonRows rows={2} />
	{:else if !model.view.done}
		<p class="text-sm">
			{workspace.t('ui.ws.unsubscribe.text', { tenant: model.view.tenantName })}
		</p>
		<Button class="min-h-11 w-full" disabled={model.busy} onclick={() => model.unsubscribe()}>
			{workspace.t('ui.ws.unsubscribe.button')}
		</Button>
	{:else if model.thanked}
		<p class="text-sm" role="status">{workspace.t('ui.ws.unsubscribe.thanks')}</p>
	{:else}
		<p class="text-sm" role="status">{workspace.t('ui.ws.unsubscribe.done', { tenant: model.view.tenantName })}</p>
		<form class="space-y-3 border-t pt-3" onsubmit={sendReason}>
			<FormField id="unsub-reason" label={workspace.t('ui.ws.unsubscribe.reason')}>
				<Textarea id="unsub-reason" rows={3} maxlength={500} bind:value={model.reason} />
			</FormField>
			<Button type="submit" class="w-full min-h-11" variant="outline" disabled={model.busy || !model.reason.trim()}>
				<MessageSquareText aria-hidden="true" />{workspace.t('ui.ws.unsubscribe.send_reason')}
			</Button>
		</form>
	{/if}
</PublicCard>
