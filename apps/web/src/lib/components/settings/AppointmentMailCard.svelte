<script lang="ts">
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import MailSettingsCard from '#lib/components/settings/MailSettingsCard.svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';

	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { AppointmentMailModel } from '#lib/features/settings/appointment-mail.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import AppointmentMailPreview from './AppointmentMailPreview.svelte';

	/** Settings › E-Mail › Termine. The mails name workspace, date, time and address only, never the treatment. */
	let { model, sender }: { model: AppointmentMailModel; sender: string } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void model.save();
	}
</script>

{#snippet row(id: string, title: string, hint: string | null, checked: boolean, set: (on: boolean) => void)}
	<div class="touch-target flex min-w-0 flex-1 basis-64 items-center gap-3 py-3 max-md:pe-3">
		<label for={id} class="min-w-0 flex-1 text-sm">
			<span class="block font-medium">{title}</span>
			{#if hint}<span class="text-muted-foreground block text-xs">{hint}</span>{/if}
		</label>
		<Switch {id} {checked} onCheckedChange={set} />
	</div>
{/snippet}

<MailSettingsCard
	section={{
		id: 'mail-appointments',
		icon: CalendarClock,
		title: workspace.t('ui.ws.appointment_mail.title'),
		description: workspace.t('ui.ws.appointment_mail.text'),
	}}
	status={model.loaded
		? workspace.t(
				model.value.confirmation ||
					model.value.reminder ||
					(workspace.session.hasModule('spitex') && model.value.spitexVisits)
					? 'ui.ws.mail_settings.active'
					: 'ui.ws.mail_settings.overview_off',
			)
		: undefined}
>
	<AsyncView resource={model.resource} skeleton="detail">
		<form class="grid gap-4" onsubmit={submit}>
			<div class="divide-y border-y">
				{@render row(
					`${uid}-confirmation`,
					workspace.t('ui.ws.appointment_mail.confirmation'),
					workspace.t('ui.ws.appointment_mail.confirmation_hint'),
					model.value.confirmation,
					(on) => (model.value.confirmation = on),
				)}
				<div class="flex flex-wrap items-center gap-x-4">
					{@render row(
						`${uid}-reminder`,
						workspace.t('ui.ws.appointment_mail.reminder'),
						null,
						model.value.reminder,
						(on) => (model.value.reminder = on),
					)}
					<div class="flex items-center gap-2 pb-3 @md:pb-0">
						<label for="{uid}-hours" class="text-muted-foreground text-xs whitespace-nowrap">
							{workspace.t('ui.ws.appointment_mail.hours')}
						</label>
						<InputGroup.Root class="w-28">
							<InputGroup.Input
								id="{uid}-hours"
								type="number"
								inputmode="numeric"
								min={1}
								max={168}
								disabled={!model.value.reminder}
								aria-invalid={!!model.fields.hoursBefore}
								aria-describedby={model.fields.hoursBefore ? `${uid}-hours-error` : undefined}
								bind:value={model.value.hoursBefore}
							/>
							<InputGroup.Addon align="inline-end">
								<InputGroup.Text>{workspace.t('ui.ws.appointment_mail.hours_short')}</InputGroup.Text>
							</InputGroup.Addon>
						</InputGroup.Root>
					</div>
					{#if model.fields.hoursBefore}<p id="{uid}-hours-error" class="text-destructive w-full pb-2 text-xs">
							{model.fields.hoursBefore}
						</p>{/if}
				</div>
				{#if workspace.session.hasModule('spitex')}
					{@render row(
						`${uid}-spitex`,
						workspace.t('ui.ws.appointment_mail.spitex'),
						workspace.t('ui.ws.appointment_mail.spitex_hint'),
						model.value.spitexVisits,
						(on) => (model.value.spitexVisits = on),
					)}
				{/if}
			</div>

			<div class="grid items-start gap-4 @2xl:grid-cols-2">
				<FormField
					id="{uid}-text"
					label={workspace.t('ui.ws.appointment_mail.own_text')}
					feedback={{ hint: workspace.t('ui.ws.appointment_mail.own_text_hint'), error: model.fields.text }}
				>
					<Textarea
						id="{uid}-text"
						rows={6}
						maxlength={500}
						aria-describedby="{uid}-text-{model.fields.text ? 'error' : 'hint'}"
						bind:value={model.value.text}
					/>
				</FormField>
				<AppointmentMailPreview settings={model.value} {sender} />
			</div>

			<p class="bg-muted/40 text-muted-foreground flex items-start gap-2 rounded-lg border p-3 text-xs">
				<ShieldCheck class="mt-px size-4 shrink-0 text-emerald-600" aria-hidden="true" />
				{workspace.t('ui.ws.appointment_mail.privacy')}
			</p>
			<div class="flex justify-end border-t pt-4">
				<Button type="submit" class="min-h-11" disabled={model.busy || !model.dirty}>{workspace.t('ui.save')}</Button>
			</div>
		</form>
	</AsyncView>
</MailSettingsCard>
