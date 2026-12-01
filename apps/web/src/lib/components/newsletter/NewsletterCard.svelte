<script lang="ts">
	import { onMount } from 'svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import SideCard from '@clinks/ui/kit/SideCard.svelte';
	import PastToggle from '@clinks/ui/kit/PastToggle.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { newsletterTone } from '#lib/components/common/tones';
	import { ConsentModel } from '#lib/features/newsletter/consent.svelte';
	import { partyEmails, type PartyView } from '#lib/data/parties';
	import type { ConsentView } from '@clinks/contracts/newsletter';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The contact's newsletter status with its proof; newsletters only reach «Angemeldet». */
	let { contact }: { contact: PartyView } = $props();
	const workspace = useWorkspace();
	const model = new ConsentModel(workspace, () => contact.id);
	const status = $derived(contact.party.newsletter ?? 'none');
	const emails = $derived([...new Set(partyEmails(contact))]);
	const active = $derived(
		contact.party.newsletterEmail || (status === 'subscribed' ? contact.contactable.email : null),
	);
	const history = $derived(model.history.data ?? []);
	onMount(() => model.history.connect());

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void model.save();
	}
</script>

{#snippet entry(item: ConsentView)}
	<li class="text-[13px] [overflow-wrap:anywhere]">
		<span class="font-medium">{workspace.t(`ui.ws.newsletter.status.${item.status}`)}</span>
		· {workspace.t(`ui.ws.newsletter.source.${item.source}`)} · {workspace.i18n.dateTime(item.createdAt)}
		{#if item.email}<span class="block">{item.email}</span>{/if}
		{#if item.note || item.actorName}
			<span class="text-muted-foreground block">{[item.note, item.actorName].filter(Boolean).join(' · ')}</span>
		{/if}
		{#if item.consentText}<span class="text-muted-foreground block italic">«{item.consentText}»</span>{/if}
	</li>
{/snippet}

<SideCard card={{ title: workspace.t('ui.ws.newsletter.title') }}>
	<div class="flex flex-wrap items-center gap-2">
		<StatusBadge tone={newsletterTone[status]} label={workspace.t(`ui.ws.newsletter.status.${status}`)} />
		{#if active && status === 'subscribed'}
			<span class="min-w-0 text-sm [overflow-wrap:anywhere]">{active}</span>
		{/if}
		{#if workspace.session.can('mail.write')}
			{#if status === 'subscribed'}
				<Button variant="ghost" size="sm" class="ml-auto" onclick={() => model.start('unsubscribed', active ?? '')}>
					{workspace.t('ui.ws.newsletter.unsubscribe')}
				</Button>
			{/if}
			{#if emails.length && (status !== 'subscribed' || emails.some((email) => email !== active))}
				<Button
					variant="ghost"
					size="sm"
					class="ml-auto"
					onclick={() => model.start('subscribed', emails.length === 1 ? emails[0] : '')}
				>
					{workspace.t('ui.ws.newsletter.record')}
				</Button>
			{/if}
		{/if}
	</div>
	{#if history.length > 0}
		<ul class="grid gap-2">{@render entry(history[0])}</ul>
		{#if history.length > 1}
			<PastToggle label={workspace.t('ui.ws.newsletter.history', { count: history.length - 1 })}>
				<ul class="grid gap-2">
					{#each history.slice(1) as item (item.id)}{@render entry(item)}{/each}
				</ul>
			</PastToggle>
		{/if}
	{/if}
</SideCard>

<Dialog.Root bind:open={() => model.draft !== null, (open) => !open && (model.draft = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		{#if model.draft}
			{@const draft = model.draft}
			<Dialog.Header>
				<Dialog.Title>
					{workspace.t(draft.status === 'subscribed' ? 'ui.ws.newsletter.record' : 'ui.ws.newsletter.unsubscribe')}
				</Dialog.Title>
				<Dialog.Description>
					{workspace.t(
						draft.status === 'subscribed' ? 'ui.ws.newsletter.record_text' : 'ui.ws.newsletter.unsubscribe_text',
					)}
				</Dialog.Description>
			</Dialog.Header>
			<form id="consent-form" class="space-y-4" onsubmit={submit}>
				{#if draft.status === 'subscribed' && emails.length > 1}
					<fieldset class="min-w-0 space-y-1" aria-describedby={model.errors.email ? 'consent-email-error' : undefined}>
						<legend class="mb-1 text-sm font-medium">{workspace.t('ui.ws.newsletter.choose_address')}</legend>
						{#each emails as email (email)}
							<label
								class="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 has-checked:border-primary"
							>
								<input
									type="radio"
									name="email"
									required
									value={email}
									bind:group={draft.email}
									aria-invalid={!!model.errors.email}
									class="shrink-0 accent-primary"
								/>
								<span class="min-w-0 text-sm [overflow-wrap:anywhere]">{email}</span>
							</label>
						{/each}
					</fieldset>
				{:else}
					<dl class="text-sm">
						<dt class="font-medium">{workspace.t('ui.ws.newsletter.address')}</dt>
						<dd class="mt-1 [overflow-wrap:anywhere]">{draft.email}</dd>
					</dl>
				{/if}
				{#if model.errors.email}<p id="consent-email-error" class="text-destructive text-xs" aria-live="polite">
						{model.errors.email}
					</p>{/if}
				<FormField
					id="consent-note"
					label={workspace.t('ui.ws.newsletter.note')}
					hint={workspace.t('ui.ws.newsletter.note_hint')}
					error={model.errors.note}
				>
					<Input
						id="consent-note"
						name="note"
						aria-invalid={!!model.errors.note}
						aria-describedby={model.errors.note ? 'consent-note-error' : 'consent-note-hint'}
						required
						minlength={3}
						maxlength={500}
						bind:value={draft.note}
					/>
				</FormField>
			</form>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => (model.draft = null)}>{workspace.t('ui.ws.cancel')}</Button>
				<Button type="submit" form="consent-form" disabled={model.busy}>{workspace.t('ui.save')}</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
