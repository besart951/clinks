<script lang="ts">
	import Briefcase from '@lucide/svelte/icons/briefcase';
	import Megaphone from '@lucide/svelte/icons/megaphone';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash';
	import User from '@lucide/svelte/icons/user';
	import type { MailSenderView } from '@clinks/contracts/mail';
	import type { SenderKind } from '@clinks/domain/mail-domains';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import type { MailSettingsModel } from '#lib/features/settings/mail.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The addresses mail goes out from, one column per kind of sender. */
	let { model, senders }: { model: MailSettingsModel; senders: MailSenderView[] } = $props();
	const workspace = useWorkspace();
	const kinds = {
		business: {
			icon: Briefcase,
			title: 'ui.ws.mail_settings.sender_business',
			add: 'ui.ws.mail_settings.add_business',
		},
		personal: { icon: User, title: 'ui.ws.mail_settings.sender_personal', add: 'ui.ws.mail_settings.add_personal' },
		newsletter: {
			icon: Megaphone,
			title: 'ui.ws.mail_settings.sender_newsletter',
			add: 'ui.ws.mail_settings.add_newsletter',
		},
	} as const satisfies Record<SenderKind, { icon: unknown; title: string; add: string }>;
	const order: SenderKind[] = ['business', 'personal', 'newsletter'];
</script>

<Card.Root id="mail-senders" class="scroll-mt-4">
	<Card.Header>
		<Card.Title><h2>{workspace.t('ui.ws.mail_settings.senders')}</h2></Card.Title>
		<Card.Description>{workspace.t('ui.ws.mail_settings.senders_text')}</Card.Description>
	</Card.Header>
	<Card.Content class="@container">
		<div class="grid gap-3 @2xl:grid-cols-3">
			{#each order as kind (kind)}
				{@const column = kinds[kind]}
				{@const own = senders.filter((sender) => sender.kind === kind)}
				<section class="flex min-w-0 flex-col gap-3 rounded-lg border p-3" aria-labelledby="senders-{kind}">
					<h3 id="senders-{kind}" class="flex items-center gap-2 text-sm font-medium">
						<span class="bg-muted grid size-7 place-items-center rounded-md">
							<column.icon class="size-4" aria-hidden="true" />
						</span>
						{workspace.t(column.title)}
					</h3>
					{#if own.length}
						<ul class="grid gap-2">
							{#each own as sender (sender.id)}
								<li class="flex min-w-0 items-start gap-2 rounded-md border px-2.5 py-2">
									<div class="min-w-0 flex-1">
										<button
											type="button"
											class="block max-w-full truncate text-left text-sm font-medium hover:underline"
											onclick={() => model.editSender(sender)}
										>
											{sender.address}
										</button>
										<p class="text-muted-foreground truncate text-xs">
											{sender.displayName}{#if sender.isDefault}
												· {workspace.t('ui.ws.mail_settings.default')}{/if}{#if sender.active}
												· {workspace.t('ui.ws.mail_settings.active')}{/if}
										</p>
										{#if !sender.active}<div class="mt-1">
												<StatusBadge tone="warning" label={workspace.t('ui.ws.mail_settings.fallback')} />
											</div>{/if}
									</div>
									<Button
										size="icon"
										variant="ghost"
										class="size-8 shrink-0 pointer-coarse:size-11"
										aria-label={workspace.t('ui.ws.mail_settings.remove_sender', { address: sender.address })}
										disabled={model.busy}
										onclick={() => model.removeSender(sender.id)}
									>
										<Trash class="size-4" aria-hidden="true" />
									</Button>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-muted-foreground rounded-md border border-dashed px-3 py-3 text-center text-xs">
							{workspace.t('ui.ws.mail_settings.senders_empty')}
						</p>
					{/if}
					<Button
						variant="outline"
						size="sm"
						class="mt-auto pointer-coarse:min-h-11"
						onclick={() => model.newSender(kind)}
					>
						<Plus aria-hidden="true" />{workspace.t(column.add)}
					</Button>
				</section>
			{/each}
		</div>
	</Card.Content>
</Card.Root>
