<script lang="ts">
	import type { MailSettingsView } from '@clinks/contracts/mail';
	import type { AppointmentMailSettings } from '@clinks/domain/appointment-mail';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Settings › E-Mail at a glance: how mail goes out, the senders, appointment mails and newsletter forms. */
	let {
		settings,
		appointments,
		forms,
	}: { settings: MailSettingsView; appointments: AppointmentMailSettings | null; forms: number | null } = $props();
	const workspace = useWorkspace();

	type Tone = 'good' | 'attention' | 'off';
	const dots = {
		good: 'bg-emerald-500',
		attention: 'bg-amber-500',
		off: 'bg-muted-foreground/50',
	} as const satisfies Record<Tone, string>;

	const ownDomain = $derived(settings.senders.some((sender) => sender.kind === 'business' && sender.active));
	const appointmentParts = $derived(
		appointments
			? [
					appointments.confirmation && workspace.t('ui.ws.mail_settings.overview_confirmation'),
					appointments.reminder && workspace.t('ui.ws.mail_settings.overview_reminder'),
					workspace.session.hasModule('spitex') &&
						appointments.spitexVisits &&
						workspace.t('ui.ws.mail_settings.overview_spitex'),
				].filter((part) => typeof part === 'string')
			: [],
	);
	const tiles = $derived(
		[
			{
				label: workspace.t('ui.ws.mail_settings.overview_delivery'),
				value: workspace.t(ownDomain ? 'ui.ws.mail_settings.overview_own_domain' : 'ui.ws.mail_settings.fallback'),
				tone: ownDomain ? 'good' : 'attention',
			},
			{
				label: workspace.t('ui.ws.mail_settings.overview_senders'),
				value: workspace.t('ui.ws.mail_settings.overview_senders_count', { count: settings.senders.length }),
				tone: settings.senders.length ? 'good' : 'off',
			},
			appointments && {
				label: workspace.t('ui.ws.mail_settings.overview_appointments'),
				value: appointmentParts.length ? appointmentParts.join(' · ') : workspace.t('ui.ws.mail_settings.overview_off'),
				tone: appointmentParts.length ? 'good' : 'off',
			},
			forms !== null && {
				label: workspace.t('ui.ws.mail_settings.overview_newsletter'),
				value: forms
					? workspace.t('ui.ws.mail_settings.overview_forms_count', { count: forms })
					: workspace.t('ui.ws.mail_settings.overview_forms_none'),
				tone: forms ? 'good' : 'off',
			},
		].filter((tile): tile is { label: string; value: string; tone: Tone } => !!tile),
	);
</script>

<dl class="grid grid-cols-2 gap-2 @3xl:grid-cols-4" aria-label={workspace.t('ui.ws.mail_settings.overview')}>
	{#each tiles as tile (tile.label)}
		<div class="bg-card min-w-0 rounded-lg border px-3 py-2.5">
			<dt class="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">{tile.label}</dt>
			<dd class="mt-1 flex min-w-0 items-center gap-1.5 text-sm font-medium">
				<span class="size-2 shrink-0 rounded-full {dots[tile.tone]}" aria-hidden="true"></span>
				<span class="truncate" title={tile.value}>{tile.value}</span>
			</dd>
		</div>
	{/each}
</dl>
