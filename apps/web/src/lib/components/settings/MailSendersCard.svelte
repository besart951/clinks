<script lang="ts">
	import Briefcase from '@lucide/svelte/icons/briefcase';
	import Megaphone from '@lucide/svelte/icons/megaphone';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash';
	import User from '@lucide/svelte/icons/user';
	import type { MailSenderView } from '@clinks/contracts/mail';
	import type { SenderKind } from '@clinks/domain/mail-domains';
	import MailSettingsCard from '#lib/components/settings/MailSettingsCard.svelte';
	import AtSign from '@lucide/svelte/icons/at-sign';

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

<MailSettingsCard
	section={{
		id: 'mail-senders',
		icon: AtSign,
		title: workspace.t('ui.ws.mail_settings.senders'),
		description: workspace.t('ui.ws.mail_settings.senders_text'),
	}}
	status={workspace.t('ui.ws.mail_settings.overview_senders_count', { count: senders.length })}
>
	<div class="grid gap-3 divide-y @2xl:grid-cols-3 @2xl:divide-x @2xl:divide-y-0">
		{#each order as kind (kind)}
			{@const column = kinds[kind]}
			{@const own = senders.filter((sender) => sender.kind === kind)}
			<section class="flex min-w-0 flex-col gap-2 pb-3 @2xl:pe-3 @2xl:pb-0" aria-labelledby="senders-{kind}">
				<h3 id="senders-{kind}" class="flex items-center gap-2 text-sm font-medium">
					<span class="bg-muted grid size-7 place-items-center rounded-md">
						<column.icon class="size-4" aria-hidden="true" />
					</span>
					{workspace.t(column.title)}
				</h3>
				{#if own.length}
					<ul class="grid gap-2">
						{#each own as sender (sender.id)}
							<li class="flex min-w-0 items-start gap-2 bg-muted/40 rounded-md px-2 py-2">
								<div class="min-w-0 flex-1">
									<button
										type="button"
										class="block max-w-full [overflow-wrap:anywhere] text-left text-sm font-medium hover:underline"
										onclick={() => model.editSender(sender)}
									>
										{sender.address}
									</button>
									<p class="text-muted-foreground text-xs [overflow-wrap:anywhere]">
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
</MailSettingsCard>
