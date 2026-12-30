<script lang="ts">
	import RowActions from '#lib/components/common/RowActions.svelte';
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Megaphone from '@lucide/svelte/icons/megaphone';
	import Copy from '@lucide/svelte/icons/copy';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { campaignTone } from '#lib/components/common/tones';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import MailNav from '#lib/components/mail/MailNav.svelte';
	import { CampaignListModel } from '#lib/features/mail/campaign-list.svelte';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new CampaignListModel(workspace);
	const canWrite = $derived(workspace.session.can('mail.write'));

	onMount(() => {
		const stop = model.connect();
		const stopShortcut = workspace.shortcuts.registerNewAction(() => canWrite && void create());
		return () => {
			stop();
			stopShortcut();
		};
	});

	async function create() {
		const campaign = await model.create();
		if (campaign) await navigate(`/mail/campaigns/${campaign.id}`);
	}

	function rate(part: number, total: number) {
		return total === 0 ? '—' : workspace.i18n.percent(Math.round((part / total) * 10_000));
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.campaign.title')} · CLinks</title></svelte:head>

<ModuleGate module="mail" permission="mail.read">
	<PageHeader title={workspace.t('ui.ws.module.mail')}>
		{#snippet actions()}
			{#if canWrite}<Button onclick={create}><Plus class="size-4" />{workspace.t('ui.ws.campaign.new')}</Button>{/if}
		{/snippet}
	</PageHeader>
	<MailNav />
	<AsyncView resource={model.resource} skeleton="cards" isEmpty={(rows) => rows.length === 0}>
		{#snippet empty()}
			<EmptyState
				icon={Megaphone}
				title={workspace.t('ui.ws.campaign.empty_title')}
				description={workspace.t('ui.ws.campaign.empty_text')}
			/>
		{/snippet}
		{#snippet children(campaigns)}
			<div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
				{#each campaigns as campaign (campaign.id)}
					<Card.Root
						class="hover:border-foreground/30 min-w-0 gap-3 rounded-[var(--detail-radius)] py-3 transition-colors"
					>
						<Card.Header
							class="grid-cols-[minmax(0,1fr)_auto] items-center gap-1 border-b px-3 pb-2 wrap-anywhere md:grid-cols-[minmax(0,1fr)_auto_auto]"
						>
							<Card.Title class="flex min-w-0 items-center gap-2">
								<Megaphone class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
								<a
									class="hover:underline max-md:min-h-11 max-md:content-center"
									href={href(`/mail/campaigns/${campaign.id}`)}
								>
									{campaign.name}
								</a>
							</Card.Title>
							<div class="col-span-full flex flex-wrap items-center gap-x-2 gap-y-1 md:contents">
								<span class="inline-flex md:col-start-2 md:row-start-1">
									<StatusBadge
										tone={campaignTone[campaign.status]}
										label={workspace.t(`ui.ws.campaign.status.${campaign.status}`)}
									/>
								</span>
								<Card.Description class="min-w-0 wrap-anywhere md:col-span-full md:row-start-2">
									{campaign.status === 'sent' && campaign.sentAt
										? workspace.t('ui.ws.campaign.subtitle', {
												audience: model.audienceOf(campaign),
												date: workspace.i18n.date(campaign.sentAt),
											})
										: campaign.status === 'scheduled' && campaign.scheduledAt
											? workspace.t('ui.ws.campaign.subtitle', {
													audience: model.audienceOf(campaign),
													date: workspace.i18n.dateTime(campaign.scheduledAt),
												})
											: workspace.t('ui.ws.campaign.audience_label', { tag: model.audienceOf(campaign) })}
								</Card.Description>
							</div>
							{#if canWrite}
								<div class="col-start-2 row-start-1 justify-self-end md:col-start-3">
									<RowActions
										label={workspace.t('ui.ws.actions_for', { name: campaign.name })}
										actions={[
											{
												label: workspace.t('ui.ws.campaign.duplicate'),
												icon: Copy,
												onselect: () => model.duplicate(campaign),
											},
											...(campaign.status !== 'sent'
												? [
														{
															label: workspace.t('ui.ws.delete'),
															icon: Trash2,
															destructive: true,
															onselect: () => model.remove(campaign),
														},
													]
												: []),
										]}
									/>
								</div>
							{/if}
						</Card.Header>
						<Card.Content class="@container space-y-3 px-3 text-sm wrap-anywhere">
							{#if campaign.status === 'sent'}
								<dl
									class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @max-[16rem]:*:contents @max-[16rem]:[&_dd]:text-end @[16rem]:grid-cols-3 @[16rem]:text-center"
								>
									<div>
										<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.campaign.recipients')}</dt>
										<dd class="font-semibold">{workspace.i18n.number(campaign.stats.recipients)}</dd>
									</div>
									<div>
										<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.campaign.stat_bounced')}</dt>
										<dd class="font-semibold">{rate(campaign.stats.bounced, campaign.stats.recipients)}</dd>
									</div>
									<div>
										<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.campaign.stat_unsubscribes')}</dt>
										<dd class="font-semibold">{rate(campaign.stats.unsubscribes, campaign.stats.recipients)}</dd>
									</div>
								</dl>
							{:else}
								<p class="text-muted-foreground line-clamp-2">
									{campaign.subject || workspace.t('ui.ws.mail.no_subject')}
								</p>
							{/if}
						</Card.Content>
					</Card.Root>
				{/each}
			</div>
		{/snippet}
	</AsyncView>
</ModuleGate>
