<script lang="ts">
	import type { BookingSettingsInput } from '@clinks/contracts/booking-admin';
	import { bookingCantons, bookingSlug } from '@clinks/contracts/booking-admin';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	import BookingLinks from './BookingLinks.svelte';
	let { model }: { model: BookingPractice } = $props();
	const w = $derived(model.workspace);
	function initial(): BookingSettingsInput {
		const { publicToken, ...editable } = model.settings!;
		void publicToken;
		return editable;
	}
	let form = $state(initial());
	let slug = $state(form.slug ?? '');
	let emails = $state(form.notifyEmails.join(', '));
	const slugError = $derived(slug !== '' && !bookingSlug.safeParse(slug).success);
	const numbers = [
		['minNoticeMinutes', 0, 43200],
		['maxHorizonDays', 1, 365],
		['cancellationCutoffHours', 0, 168],
		['maxOpenBookingsPerEmail', 1, 30],
	] as const;
</script>

<form
	class="booking-form"
	onsubmit={(e) => {
		e.preventDefault();
		if (slugError) return;
		void model.act(() =>
			model.repo.saveSettings({
				...$state.snapshot(form),
				slug: slug || null,
				notifyEmails: emails
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean),
			}),
		);
	}}
>
	<fieldset class="booking-group">
		<legend>{w.t('ui.ws.booking.group.status')}</legend>
		<label class="check">
			<Switch bind:checked={form.enabled} />
			<span>
				{w.t('ui.ws.booking.enabled')}
				<small class="hint">{w.t(form.enabled ? 'ui.ws.booking.active' : 'ui.ws.booking.paused')}</small>
			</span>
		</label>
		<label>
			{w.t('ui.ws.booking.slug')}<input
				bind:value={slug}
				maxlength="48"
				aria-invalid={slugError}
				aria-describedby="booking-slug-help"
			/>
		</label>
		<small id="booking-slug-help" class="hint">{w.t('ui.ws.booking.slug_hint')}</small>
	</fieldset>
	<fieldset class="booking-group">
		<legend>{w.t('ui.ws.booking.group.flow')}</legend>
		<label>
			{w.t('ui.ws.booking.approval_mode')}<select bind:value={form.approvalMode}>
				<option value="instant">{w.t('ui.ws.booking.instant')}</option><option value="manual">
					{w.t('ui.ws.booking.manual')}
				</option>
			</select>
		</label>
		<div class="booking-fields">
			<label>
				{w.t('ui.ws.booking.slot_step_minutes')}<select bind:value={form.slotStepMinutes}>
					{#each [5, 10, 15, 20, 30, 60] as minutes (minutes)}<option value={minutes}>{minutes}</option>{/each}
				</select>
			</label>
			{#each numbers as [field, min, max] (field)}<label>
					{w.t('ui.ws.booking.' + field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()))}<input
						type="number"
						required
						{min}
						{max}
						bind:value={form[field]}
					/>
				</label>{/each}
		</div>
	</fieldset>
	<fieldset class="booking-group">
		<legend>{w.t('ui.ws.booking.group.holidays')}</legend>
		<label class="narrow">
			{w.t('ui.ws.booking.canton')}<select bind:value={form.canton}>
				<option value={null}>—</option>{#each bookingCantons as code (code)}<option value={code}>{code}</option>{/each}
			</select>
		</label>
		<label class="check">
			<Switch bind:checked={form.autoBlockCantonHolidays} />{w.t('ui.ws.booking.auto_block')}
		</label>
	</fieldset>
	<fieldset class="booking-group">
		<legend>{w.t('ui.ws.booking.group.guests')}</legend>
		<label class="check">
			<Switch bind:checked={form.requireBirthday} />{w.t('ui.ws.booking.require_birthday')}
		</label>
		<label>
			{w.t('ui.ws.booking.template')}<select bind:value={form.defaultContractTemplateId}>
				<option value={null}>—</option>{#each model.templates as template (template.id)}<option value={template.id}>
						{template.title}
					</option>{/each}
			</select>
		</label>
	</fieldset>
	<fieldset class="booking-group">
		<legend>{w.t('ui.ws.booking.group.contact')}</legend>
		<label>{w.t('ui.ws.booking.public_phone')}<input type="tel" maxlength="50" bind:value={form.publicPhone} /></label>
		<label>{w.t('ui.ws.booking.notify_emails')}<input type="email" multiple bind:value={emails} /></label>
	</fieldset>
	<details>
		<summary>{w.t('ui.ws.booking.public_texts')}</summary>
		<label>{w.t('ui.ws.booking.intro_text')}<textarea maxlength="3000" bind:value={form.introText}></textarea></label>
		<label>
			{w.t('ui.ws.booking.cancellation_policy_text')}<textarea maxlength="3000" bind:value={form.cancellationPolicyText}
			></textarea>
		</label>
		<label>{w.t('ui.ws.booking.privacy_policy_url')}<input type="url" bind:value={form.privacyPolicyUrl} /></label>
	</details>
	<Button type="submit" class="min-h-11 justify-self-start" disabled={model.busy || slugError}>
		{w.t('ui.ws.booking.save')}
	</Button>
</form>
{#if model.settings}<BookingLinks settings={model.settings} slugPreview={slugError ? null : slug} />{/if}
