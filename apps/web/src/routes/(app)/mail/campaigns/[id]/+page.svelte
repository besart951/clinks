<script lang="ts">
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import PencilLine from '@lucide/svelte/icons/pencil-line';
	import Eye from '@lucide/svelte/icons/eye';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import UserCheck from '@lucide/svelte/icons/user-check';
	import Send from '@lucide/svelte/icons/send';
	import Users from '@lucide/svelte/icons/users';

	import LabelChecklist from '#lib/components/contacts/LabelChecklist.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Check from '@lucide/svelte/icons/check';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleX from '@lucide/svelte/icons/circle-x';

	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Stepper from '@clinks/ui/kit/Stepper.svelte';
	import UnderlineTabs from '@clinks/ui/kit/UnderlineTabs.svelte';
	import Initials from '@clinks/ui/kit/Initials.svelte';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { campaignStatuses } from '@clinks/domain/mail';
	import { href } from '#lib/navigation';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import UnsavedChangesGuard from '#lib/components/common/UnsavedChangesGuard.svelte';
	import { campaignTone } from '#lib/components/common/tones';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import { CampaignEditorModel } from '#lib/features/mail/campaign.svelte';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import { fillPlaceholders, placeholders } from '@clinks/domain/placeholders';
	import type { CampaignId } from '@clinks/domain/ids';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new CampaignEditorModel(workspace, page.params.id as CampaignId);
	const sample = $derived(model.recipients[0] ?? null);
	const company = $derived(workspace.session.tenant?.name ?? '');
	const people = new PeopleDirectory(workspace);
	let tab = $state('content');
	onMount(() => {
		return model.resource.connect();
	});

	function insert(placeholder: string) {
		model.value.body = `${model.value.body}{${placeholder}}`;
	}
</script>

<svelte:head><title>{model.value.name || workspace.t('ui.ws.campaign.title')} · CLinks</title></svelte:head>
<UnsavedChangesGuard dirty={model.dirty} />

<ModuleGate module="mail" permission="mail.read">
	<AsyncView resource={model.resource} skeleton="detail">
		{#snippet children({ campaign, audience, catalog })}
			{@const statusIndex = campaignStatuses.indexOf(campaign.status)}
			{@const okChecks = model.checks.filter((check) => check.level === 'ok').length}
			<a
				class="text-muted-foreground hover:text-foreground inline-flex h-7 items-center gap-1 pr-2 text-[13px]"
				href={href('/mail/campaigns')}
			>
				<ChevronLeft class="size-4" />{workspace.t('ui.ws.campaign.title')}
			</a>
			<header class="mt-1 mb-3 flex flex-wrap items-start gap-2 wrap-anywhere">
				<div class="grid min-w-56 flex-1 gap-1.5">
					<h1 class="text-xl font-semibold tracking-tight sm:text-2xl">{model.value.name}</h1>
					<div class="text-muted-foreground flex flex-wrap items-center gap-2 text-[13px]">
						<StatusBadge
							tone={campaignTone[campaign.status]}
							label={workspace.t(`ui.ws.campaign.status.${campaign.status}`)}
						/>
						<span>{model.audienceNames || workspace.t('ui.ws.campaign.choose_audience')}</span>
						<span>·</span>
						<span>{workspace.t('ui.ws.campaign.recipient_count', { count: audience.count })}</span>
					</div>
				</div>
				<div class="flex flex-wrap gap-2">
					{#if model.editable && model.dirty}<Button
							variant="outline"
							disabled={model.busy}
							onclick={() => model.save()}
						>
							{workspace.t('ui.save')}
						</Button>{/if}
					{#if campaign.status === 'draft' && model.editable}<Button
							disabled={model.busy}
							onclick={() => {
								if (model.checks.some((check) => check.level === 'error')) tab = 'review';
								void model.step('review');
							}}
						>
							{workspace.t('ui.ws.campaign.submit_review')}
						</Button>{/if}
					{#if ['review', 'approved', 'scheduled'].includes(campaign.status) && workspace.session.can('mail.write')}
						<Button variant="outline" disabled={model.busy} onclick={() => model.step('withdraw')}>
							{workspace.t('ui.ws.campaign.back_to_draft')}
						</Button>
					{/if}
				</div>
			</header>
			<div class="mb-4 max-md:sr-only">
				<Stepper
					steps={campaignStatuses.map((status, index) => ({
						label: workspace.t(`ui.ws.campaign.status.${status}`),
						state:
							index < statusIndex || campaign.status === 'sent' ? 'done' : index === statusIndex ? 'current' : 'todo',
					}))}
				/>
			</div>
			{#if campaign.status === 'review'}
				<div
					class="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-4 py-3"
				>
					<span class="grid size-8 place-items-center rounded-full bg-[var(--warning)]/15 text-[var(--warning)]">
						<TriangleAlert class="size-4" />
					</span>
					<div class="min-w-0 flex-1">
						<p class="text-sm font-semibold">
							{model.submittedByMe
								? workspace.t('ui.ws.campaign.review_waiting')
								: workspace.t('ui.ws.campaign.review_banner')}
						</p>
						<p class="text-muted-foreground text-[13px]">
							{model.submittedByMe
								? workspace.t('ui.ws.campaign.review_waiting_text')
								: workspace.t('ui.ws.campaign.review_banner_text')}
						</p>
					</div>
					{#if workspace.session.can('mail.write')}<Button disabled={model.busy} onclick={() => model.step('approve')}>
							{workspace.t('ui.ws.campaign.approve')}
						</Button>{/if}
				</div>
			{/if}
			<UnderlineTabs
				bind:value={tab}
				label={workspace.t('ui.ws.campaign.tabs')}
				tabs={[
					{ value: 'content', label: workspace.t('ui.ws.campaign.tab_content') },
					{ value: 'recipients', label: workspace.t('ui.ws.campaign.tab_recipients'), count: model.recipients.length },
					{
						value: 'review',
						label: workspace.t('ui.ws.campaign.tab_review'),
						count: `${okChecks}/${model.checks.length}`,
					},
					...(campaign.status === 'sent'
						? [{ value: 'results', label: workspace.t('ui.ws.campaign.tab_results') }]
						: []),
				]}
			/>

			{#if tab === 'content'}
				<div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
					<div class="min-w-0 space-y-3">
						{#if model.healthData}
							<p
								class="bg-muted/50 text-muted-foreground flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px]"
								data-testid="health-notice"
							>
								<ShieldAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
								{workspace.t('ui.ws.campaign.health_notice')}
							</p>
						{/if}
						<AccordionSection
							section={{ id: 'campaign-content', icon: PencilLine, title: workspace.t('ui.ws.campaign.tab_content') }}
						>
							<fieldset disabled={!model.editable} class="space-y-4">
								<FormField id="cp-name" label={workspace.t('ui.ws.campaign.name')}>
									<Input id="cp-name" bind:value={model.value.name} />
								</FormField>
								<div class="space-y-1.5" role="group" aria-labelledby="cp-audience">
									<p id="cp-audience" class="text-sm font-medium">{workspace.t('ui.ws.campaign.audience')}</p>
									<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.campaign.audience_hint')}</p>
									<div class="max-h-64 overflow-y-auto rounded-lg border p-2">
										<LabelChecklist
											{catalog}
											bind:value={model.value.audienceLabels}
											count={(id) => model.audienceCount(id)}
											disabled={!model.editable}
										/>
									</div>
								</div>
								<FormField
									id="cp-subject"
									label={workspace.t('ui.ws.mail.subject')}
									hint={workspace.t('ui.ws.campaign.length', { count: model.value.subject.length })}
								>
									<Input id="cp-subject" bind:value={model.value.subject} />
								</FormField>
								<FormField
									id="cp-preview"
									label={workspace.t('ui.ws.campaign.preview_text')}
									hint={workspace.t('ui.ws.campaign.preview_hint')}
								>
									<Input id="cp-preview" bind:value={model.value.previewText} />
								</FormField>
								<FormField id="cp-body" label={workspace.t('ui.ws.mail.message')}>
									<div class="space-y-2">
										<div class="flex flex-wrap gap-1">
											{#each placeholders as placeholder (placeholder)}<Button
													type="button"
													variant="outline"
													size="xs"
													onclick={() => insert(placeholder)}
												>
													{`{${placeholder}}`}
												</Button>{/each}
										</div>
										<Textarea id="cp-body" rows={12} bind:value={model.value.body} class="font-mono text-sm" />
									</div>
								</FormField>
							</fieldset>
						</AccordionSection>
					</div>

					<div class="min-w-0 space-y-3">
						<AccordionSection
							section={{ id: 'campaign-preview', icon: Eye, title: workspace.t('ui.ws.campaign.preview') }}
						>
							<p class="text-muted-foreground mb-2 text-xs wrap-anywhere">
								{sample
									? workspace.t('ui.ws.campaign.preview_for', { email: sample.email })
									: workspace.t('ui.ws.campaign.preview_sample')}
							</p>
							<div class="space-y-2 text-sm wrap-anywhere">
								<p class="font-semibold">
									{fillPlaceholders(model.value.subject, sample, company) || workspace.t('ui.ws.mail.no_subject')}
								</p>
								<p class="text-muted-foreground text-xs">{model.value.previewText}</p>
								<hr />
								<p class="whitespace-pre-wrap">{fillPlaceholders(model.value.body, sample, company)}</p>
								<p class="text-muted-foreground border-t pt-2 text-[11px]">
									{workspace.t('ui.ws.campaign.footer', { company })}
								</p>
							</div>
						</AccordionSection>
					</div>
				</div>
			{:else if tab === 'review'}
				<div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
					<section class="bg-card min-w-0 rounded-[var(--detail-radius)] border p-3 wrap-anywhere">
						<header class="mb-2 flex flex-wrap items-center gap-2">
							<h2 class="flex items-center gap-2 text-sm font-semibold">
								<ClipboardCheck class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />{workspace.t(
									'ui.ws.campaign.checks',
								)}
							</h2>
							<span class="text-muted-foreground text-[13px]">
								{workspace.t('ui.ws.campaign.checks_of', { done: okChecks, total: model.checks.length })}
							</span>
						</header>
						<div class="bg-muted mb-2 h-1.5 overflow-hidden rounded-full">
							<div
								class="bg-success h-full rounded-full transition-[width] duration-500"
								style:width="{(okChecks / Math.max(1, model.checks.length)) * 100}%"
							></div>
						</div>
						<ul class="divide-y">
							{#each model.checks as check (check.key)}
								<li class="flex items-center gap-3 py-2.5 text-sm">
									<span
										class="grid size-6 shrink-0 place-items-center rounded-full {check.level === 'ok'
											? 'bg-success/10 text-success'
											: check.level === 'warning'
												? 'bg-[var(--warning)]/10 text-[var(--warning)]'
												: 'bg-destructive/10 text-destructive'}"
									>
										{#if check.level === 'ok'}<Check
												class="size-3.5"
											/>{:else if check.level === 'warning'}<TriangleAlert class="size-3.5" />{:else}<CircleX
												class="size-3.5"
											/>{/if}
									</span>
									<span class="flex-1">{workspace.t(check.key, check.params)}</span>
									{#if check.level !== 'ok' && model.editable}<Button
											variant="ghost"
											size="sm"
											onclick={() => (tab = 'content')}
										>
											{workspace.t('ui.ws.campaign.fix')} →
										</Button>{/if}
								</li>
							{/each}
						</ul>
					</section>
					<div class="grid grid-cols-1 gap-4">
						{#if campaign.status === 'approved' && workspace.session.can('mail.write')}
							<AccordionSection
								section={{ id: 'campaign-send', icon: Send, title: workspace.t('ui.ws.campaign.sending') }}
							>
								<div class="space-y-3">
									<p class="text-muted-foreground text-[13px]">
										{workspace.t('ui.ws.campaign.audience_now', { count: audience.count })}
										{#if audience.suppressed > 0}
											{workspace.t('ui.ws.campaign.audience_suppressed', { count: audience.suppressed })}
										{/if}
									</p>
									<FormField id="cp-schedule" label={workspace.t('ui.ws.campaign.schedule_at')}>
										<Input id="cp-schedule" type="datetime-local" required bind:value={model.scheduleAt} />
									</FormField>
									<div class="flex flex-wrap gap-2">
										<Button
											variant="outline"
											disabled={model.busy || !model.scheduleAt || audience.count === 0}
											onclick={() => model.schedule(false)}
										>
											{workspace.t('ui.ws.campaign.schedule')}
										</Button>
										<Button disabled={model.busy || audience.count === 0} onclick={() => model.schedule(true)}>
											{workspace.t('ui.ws.campaign.send_now', { count: audience.count })}
										</Button>
										<Button variant="ghost" disabled={model.busy} onclick={() => model.sendTest()}>
											{workspace.t('ui.ws.campaign.send_test')}
										</Button>
									</div>
								</div>
							</AccordionSection>
						{/if}
						<section class="bg-card min-w-0 rounded-[var(--detail-radius)] border p-3 wrap-anywhere">
							<h2 class="mb-2 flex items-center gap-2 border-b pb-2 text-sm font-semibold">
								<UserCheck class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />{workspace.t(
									'ui.ws.campaign.responsibility',
								)}
							</h2>
							<dl class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 text-[13px]">
								<dt class="text-muted-foreground">{workspace.t('ui.ws.campaign.approved_by')}</dt>
								<dd>{people.get(campaign.approvedBy)?.name ?? '—'}</dd>
								<dt class="text-muted-foreground">{workspace.t('ui.ws.campaign.scheduled_label')}</dt>
								<dd>{campaign.scheduledAt ? workspace.i18n.dateTime(campaign.scheduledAt) : '—'}</dd>
							</dl>
						</section>
					</div>
				</div>
			{:else if tab === 'recipients'}
				<section class="bg-card min-w-0 rounded-[var(--detail-radius)] border">
					<h2 class="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
						<Users class="text-muted-foreground size-4" aria-hidden="true" />{workspace.t(
							'ui.ws.campaign.tab_recipients',
						)}
					</h2>
					<ul class="divide-y">
						{#each model.recipients as recipient, index (recipient.id)}
							<li class="rise flex items-center gap-2 px-3 py-2 text-sm" style:--i={Math.min(index, 20)}>
								<Initials name={recipient.displayName} />
								<div class="grid min-w-0 flex-1 gap-x-3 wrap-anywhere sm:grid-cols-2">
									<a class="font-medium hover:underline" href={href(`/contacts/${recipient.id}`)}>
										{recipient.displayName}
									</a>
									<span class="text-muted-foreground text-xs sm:text-end sm:text-sm">{recipient.email}</span>
								</div>
							</li>
						{:else}
							<li class="text-muted-foreground px-4 py-8 text-center text-sm">
								{workspace.t(
									model.value.audienceLabels.length
										? 'ui.ws.campaign.check_no_recipients'
										: 'ui.ws.campaign.choose_audience',
								)}
							</li>
						{/each}
					</ul>
				</section>
			{:else}
				<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
					{#each [['recipients', campaign.stats.recipients], ['sent', campaign.stats.sent], ['bounced', campaign.stats.bounced], ['unsubscribes', campaign.stats.unsubscribes]] as const as [key, value] (key)}
						<div class="bg-card grid gap-1 rounded-xl border p-4 shadow-[var(--shadow-sm)]">
							<span class="text-muted-foreground text-[13px]">{workspace.t(`ui.ws.campaign.stat_${key}`)}</span>
							<span class="text-[28px] leading-9 font-semibold tabular-nums">{value}</span>
						</div>
					{/each}
				</div>
				<p class="text-muted-foreground mt-3 text-[13px]">{workspace.t('ui.ws.campaign.no_tracking')}</p>
				{#if workspace.demo && model.recipients[0]}
					{@const demo = workspace.demo}
					<a
						class="text-primary mt-2 inline-block text-[13px] wrap-anywhere underline-offset-2 hover:underline"
						href={href(
							`/unsubscribe/${demo.unsubscribeToken(model.recipients[0].id, campaign.id, model.recipients[0].email)}`,
						)}
					>
						{workspace.t('ui.ws.campaign.demo_unsubscribe', { email: model.recipients[0].email })}
					</a>
				{/if}
			{/if}
		{/snippet}
	</AsyncView>
</ModuleGate>
