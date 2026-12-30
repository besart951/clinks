<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import MailOpen from '@lucide/svelte/icons/mail-open';

	import type { MailMessage } from '@clinks/domain/mail';
	import type { PartyView } from '#lib/data/parties/directory';
	import SenderCard from './SenderCard.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import DeliveryNote from './DeliveryNote.svelte';

	/**
	 * The mails of a conversation, oldest first; the earlier ones folded to one line, the newest open. Each
	 * sender's name opens a card about them (`contactFor`).
	 */
	let { mails, contactFor }: { mails: MailMessage[]; contactFor: (mail: MailMessage) => PartyView | null } = $props();
	const workspace = useWorkspace();
</script>

{#snippet head(mail: MailMessage, summary = false)}
	<span class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
		{#if summary}
			<span class="font-medium">{mail.fromName || mail.from}</span>
		{:else}
			<SenderCard name={mail.fromName} address={mail.from} contact={contactFor(mail)} />
			{#if mail.fromName}<span class="text-muted-foreground min-w-0 text-xs">{mail.from}</span>{/if}
		{/if}
		<time datetime={mail.sentAt} class="text-muted-foreground text-xs tabular-nums sm:ms-auto">
			{workspace.i18n.dateTime(mail.sentAt)}
		</time>
	</span>
{/snippet}

<ol class="space-y-3 wrap-anywhere">
	{#each mails as mail, index (mail.id)}
		<li>
			{#if index < mails.length - 1}
				<details class="group bg-card rounded-[var(--detail-radius)] border">
					<summary
						class="hover:bg-muted/60 focus-visible:ring-ring grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-lg px-3 py-2 focus-visible:ring-2"
					>
						{@render head(mail, true)}
						<ChevronDown class="text-muted-foreground size-4 group-open:rotate-180" aria-hidden="true" />
						<span class="text-muted-foreground col-span-full block truncate text-xs group-open:hidden">
							{mail.body.replace(/\s+/g, ' ').slice(0, 120)}
						</span>
					</summary>
					<div class="space-y-2 border-t px-3 py-3">
						<div class="text-sm">
							<SenderCard name={mail.fromName} addressOnly address={mail.from} contact={contactFor(mail)} />
						</div>
						<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.mail.to')}: {mail.to.join(', ')}</p>
						<p class="text-sm leading-relaxed whitespace-pre-wrap">{mail.body}</p>
					</div>
				</details>
			{:else}
				<article class="bg-card rounded-[var(--detail-radius)] border" aria-label={mail.fromName || mail.from}>
					<header class="flex items-start gap-2 border-b px-3 py-2">
						<MailOpen class="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
						<div class="min-w-0 flex-1 space-y-1">
							{@render head(mail)}
							<p class="text-muted-foreground text-xs">
								{workspace.t('ui.ws.mail.to')}: {mail.to.join(', ')}
								<DeliveryNote delivery={mail.delivery} />
							</p>
						</div>
					</header>
					<p class="p-3 text-sm leading-relaxed whitespace-pre-wrap">{mail.body}</p>
				</article>
			{/if}
		</li>
	{/each}
</ol>
