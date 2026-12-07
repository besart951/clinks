<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import { appointmentMailText, appointmentWhen, type AppointmentMailSettings } from '@clinks/domain/appointment-mail';
	import { streetLine } from '@clinks/domain/address';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * The mail a contact gets, written by the same rules as the server: a reminder when reminders are on, else the
	 * confirmation, for a sample contact the day after tomorrow at 14:30.
	 */
	let { settings, sender }: { settings: AppointmentMailSettings; sender: string } = $props();
	const workspace = useWorkspace();
	const tenant = $derived(workspace.session.tenant);

	function sampleStart() {
		const start = new Date();
		start.setDate(start.getDate() + 2);
		start.setHours(14, 30, 0, 0);
		return start.toISOString();
	}
	const start = sampleStart();

	const mail = $derived(
		appointmentMailText((key, params) => workspace.t(key, params), settings.reminder ? 'reminder' : 'confirmation', {
			name: workspace.t('ui.ws.appointment_mail.sample_name'),
			tenant: tenant?.name ?? '',
			when: appointmentWhen({ start, arrivalWindow: null }, tenant?.timeZone || 'Europe/Zurich', workspace.i18n.locale),
			address: tenant
				? [streetLine(tenant.address), `${tenant.address.zip} ${tenant.address.city}`.trim()].filter(Boolean).join(', ')
				: '',
			text: settings.text,
		}),
	);
</script>

<figure class="grid min-w-0 gap-1.5" aria-labelledby="appointment-mail-preview">
	<figcaption id="appointment-mail-preview" class="flex items-center justify-between gap-2 text-sm font-medium">
		<span class="flex items-center gap-2">
			<Eye class="text-primary size-4" aria-hidden="true" />{workspace.t('ui.ws.appointment_mail.preview')}
		</span>
		<span class="text-muted-foreground text-xs">{workspace.t('ui.ws.appointment_mail.preview_live')}</span>
	</figcaption>
	<div class="bg-background min-w-0 rounded-lg border text-sm">
		<div class="border-b px-3 py-2">
			<p class="text-muted-foreground truncate text-xs">
				{workspace.t('ui.ws.appointment_mail.preview_from')}: {sender}
			</p>
			<p class="font-medium">{mail.subject}</p>
		</div>
		<p class="px-3 py-2.5 leading-relaxed whitespace-pre-line">{mail.text}</p>
	</div>
</figure>
