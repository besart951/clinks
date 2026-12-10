<script lang="ts">
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Info from '@lucide/svelte/icons/info';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import MailDomainCard from '#lib/components/settings/MailDomainCard.svelte';
	import MailSenderDialog from '#lib/components/settings/MailSenderDialog.svelte';
	import NewsletterFormsCard from '#lib/components/newsletter/NewsletterFormsCard.svelte';
	import AppointmentMailCard from '#lib/components/settings/AppointmentMailCard.svelte';
	import MailFilingCard from '#lib/components/settings/MailFilingCard.svelte';
	import MailOverview from '#lib/components/settings/MailOverview.svelte';
	import MailSendersCard from '#lib/components/settings/MailSendersCard.svelte';
	import { MailSettingsModel } from '#lib/features/settings/mail.svelte';
	import { AppointmentMailModel } from '#lib/features/settings/appointment-mail.svelte';
	import { NewsletterFormsModel } from '#lib/features/settings/newsletter-forms.svelte';
	import { href } from '#lib/navigation';
	import type { MailSettingsView } from '@clinks/contracts/mail';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new MailSettingsModel(workspace);
	const appointments = new AppointmentMailModel(workspace);
	const newsletter = workspace.session.hasModule('mail') ? new NewsletterFormsModel(workspace) : null;
	onMount(() => {
		void appointments.load();
		const stops = [model.resource.connect(), newsletter?.connect()];
		return () => stops.forEach((stop) => stop?.());
	});

	const sections = [
		{ id: 'mail-domains', label: 'ui.ws.mail_settings.nav_domains' },
		{ id: 'mail-filing', label: 'ui.ws.mail_settings.nav_filing' },
		{ id: 'mail-senders', label: 'ui.ws.mail_settings.nav_senders' },
		{ id: 'mail-appointments', label: 'ui.ws.mail_settings.nav_appointments' },
		...(newsletter ? [{ id: 'mail-newsletter', label: 'ui.ws.mail_settings.nav_newsletter' }] : []),
	] as const;
	let jump = 0;

	/** Scrolls to a section and, once there, moves focus to its heading so keyboard use continues from it. */
	async function goTo(event: MouseEvent, id: string) {
		event.preventDefault();
		const target = document.getElementById(id);
		const heading = target?.querySelector('h2');
		if (!target || !heading) return;
		const request = ++jump;
		heading.tabIndex = -1;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		await target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
		if (request === jump) heading.focus({ preventScroll: true });
	}

	function sender(settings: MailSettingsView) {
		const business =
			settings.senders.find((entry) => entry.kind === 'business' && entry.isDefault) ??
			settings.senders.find((entry) => entry.kind === 'business');
		const name = business?.displayName || workspace.session.tenant?.name || '';
		return business?.active
			? `${name} <${business.address}>`
			: `${name} · ${workspace.t('ui.ws.mail_settings.fallback')}`;
	}

	function addDomain(event: SubmitEvent) {
		event.preventDefault();
		void model.addDomain();
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.mail')} · CLinks</title></svelte:head>

<ModuleGate permission="settings.manage">
	<PageHeader title={workspace.t('ui.ws.settings.mail')} description={workspace.t('ui.ws.mail_settings.text')} />
	<AsyncView resource={model.resource}>
		{#snippet children({ settings, members })}
			<div class="@container space-y-6">
				<MailOverview
					{settings}
					appointments={appointments.loaded ? appointments.value : null}
					forms={newsletter ? (newsletter.resource.data?.length ?? 0) : null}
				/>
				<nav aria-label={workspace.t('ui.ws.mail_settings.nav')} class="-mt-2 flex flex-wrap gap-1">
					{#each sections as section (section.id)}
						<a
							href={href('/settings/mail')}
							class="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 inline-flex min-h-9 items-center rounded-md px-2.5 text-sm font-medium focus-visible:ring-[3px] focus-visible:outline-none pointer-coarse:min-h-11"
							onclick={(event) => goTo(event, section.id)}
						>
							{workspace.t(section.label)}
						</a>
					{/each}
				</nav>
				{#if !settings.relay}
					<Alert.Root class="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
						<Info class="size-4" />
						<Alert.Description class="text-inherit">{workspace.t('ui.ws.mail_settings.no_relay')}</Alert.Description>
					</Alert.Root>
				{:else if model.demo}
					<Alert.Root>
						<Info class="size-4" />
						<Alert.Description>{workspace.t('ui.ws.mail_settings.demo')}</Alert.Description>
					</Alert.Root>
				{/if}
				<Card.Root id="mail-domains" class="scroll-mt-4">
					<Card.Header>
						<Card.Title><h2>{workspace.t('ui.ws.mail_settings.domains')}</h2></Card.Title>
						<Card.Description>{workspace.t('ui.ws.mail_settings.domains_text')}</Card.Description>
					</Card.Header>
					<Card.Content class="@container space-y-4">
						{#each settings.domains as domain (domain.id)}
							<MailDomainCard {domain} {model} />
						{/each}
						<form class="grid gap-3 @xl:grid-cols-[minmax(0,1fr)_14rem_auto] @xl:items-end" onsubmit={addDomain}>
							<FormField
								id="md-domain"
								label={workspace.t('ui.ws.mail_settings.domain')}
								error={model.domainError || undefined}
							>
								<Input id="md-domain" placeholder="praxis.ch" autocomplete="off" required bind:value={model.domain} />
							</FormField>
							<FormField id="md-purpose" label={workspace.t('ui.ws.mail_settings.purpose')}>
								<Choice
									id="md-purpose"
									bind:value={model.purpose}
									options={(['business', 'newsletter'] as const).map((purpose) => ({
										value: purpose,
										label: workspace.t(`ui.ws.mail_settings.purpose_${purpose}`),
									}))}
								/>
							</FormField>
							<Button type="submit" class="min-h-9 pointer-coarse:min-h-11" disabled={model.busy}>
								<Plus class="size-4" />{workspace.t('ui.ws.mail_settings.add_domain')}
							</Button>
						</form>
					</Card.Content>
				</Card.Root>
				<MailFilingCard {model} address={settings.filingAddress} />
				<MailSendersCard {model} senders={settings.senders} />
				<AppointmentMailCard model={appointments} sender={sender(settings)} />
				{#if newsletter}<NewsletterFormsCard model={newsletter} />{/if}
			</div>
			<MailSenderDialog {model} {members} />
		{/snippet}
	</AsyncView>
</ModuleGate>
