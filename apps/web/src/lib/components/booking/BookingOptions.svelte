<script lang="ts">
	import type { BookingSettingsInput } from '@clinks/contracts/booking-admin';
	import { bookingCantons, bookingSlug } from '@clinks/contracts/booking-admin';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	import BookingLinks from './BookingLinks.svelte';
	import BookingGroup from './BookingGroup.svelte';
	let { model }: { model: BookingPractice } = $props();
	const workspace = $derived(model.workspace);
	const uid = $props.id();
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
	const none = { value: '', label: '—' };

	function label(field: (typeof numbers)[number][0]) {
		return workspace.t('ui.ws.booking.' + field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()));
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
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
	}
</script>

{#snippet toggle(id: string, text: string, hint: string | null, checked: boolean, set: (on: boolean) => void)}
	<label for={id} class="flex min-h-11 items-start gap-3 text-sm">
		<Switch {id} {checked} onCheckedChange={set} class="mt-0.5" />
		<span>
			{text}
			{#if hint}<span class="text-muted-foreground block text-xs">{hint}</span>{/if}
		</span>
	</label>
{/snippet}

<form class="grid min-w-0 gap-6" onsubmit={save}>
	<BookingGroup title={workspace.t('ui.ws.booking.group.status')}>
		{@render toggle(
			`${uid}-enabled`,
			workspace.t('ui.ws.booking.enabled'),
			workspace.t(form.enabled ? 'ui.ws.booking.active' : 'ui.ws.booking.paused'),
			form.enabled,
			(on) => (form.enabled = on),
		)}
		<FormField
			id="{uid}-slug"
			label={workspace.t('ui.ws.booking.slug')}
			hint={workspace.t('ui.ws.booking.slug_hint')}
			error={slugError ? workspace.t('ui.ws.booking.slug_hint') : undefined}
		>
			<Input
				id="{uid}-slug"
				bind:value={slug}
				maxlength={48}
				aria-invalid={slugError}
				aria-describedby={slugError ? `${uid}-slug-error` : `${uid}-slug-hint`}
			/>
		</FormField>
	</BookingGroup>

	<BookingGroup title={workspace.t('ui.ws.booking.group.flow')}>
		<FormField id="{uid}-approval" label={workspace.t('ui.ws.booking.approval_mode')} class="sm:max-w-sm">
			<Choice
				id="{uid}-approval"
				value={form.approvalMode}
				options={[
					{ value: 'instant', label: workspace.t('ui.ws.booking.instant') },
					{ value: 'manual', label: workspace.t('ui.ws.booking.manual') },
				]}
				onchange={(value) => (form.approvalMode = value === 'manual' ? 'manual' : 'instant')}
			/>
		</FormField>
		<div class="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
			<FormField id="{uid}-step" label={workspace.t('ui.ws.booking.slot_step_minutes')}>
				<Choice
					id="{uid}-step"
					value={String(form.slotStepMinutes)}
					options={[5, 10, 15, 20, 30, 60].map((minutes) => ({ value: String(minutes), label: String(minutes) }))}
					onchange={(value) => (form.slotStepMinutes = Number(value) as typeof form.slotStepMinutes)}
				/>
			</FormField>
			{#each numbers as [field, min, max] (field)}
				<FormField id="{uid}-{field}" label={label(field)}>
					<Input id="{uid}-{field}" type="number" inputmode="numeric" required {min} {max} bind:value={form[field]} />
				</FormField>
			{/each}
		</div>
	</BookingGroup>

	<BookingGroup title={workspace.t('ui.ws.booking.group.holidays')}>
		<FormField id="{uid}-canton" label={workspace.t('ui.ws.booking.canton')} class="sm:max-w-48">
			<Choice
				id="{uid}-canton"
				value={form.canton ?? ''}
				options={[none, ...bookingCantons.map((code) => ({ value: code, label: code }))]}
				onchange={(value) => (form.canton = bookingCantons.find((code) => code === value) ?? null)}
			/>
		</FormField>
		{@render toggle(
			`${uid}-holidays`,
			workspace.t('ui.ws.booking.auto_block'),
			null,
			form.autoBlockCantonHolidays,
			(on) => (form.autoBlockCantonHolidays = on),
		)}
	</BookingGroup>

	<BookingGroup title={workspace.t('ui.ws.booking.group.guests')}>
		{@render toggle(
			`${uid}-birthday`,
			workspace.t('ui.ws.booking.require_birthday'),
			null,
			form.requireBirthday,
			(on) => (form.requireBirthday = on),
		)}
		<FormField id="{uid}-template" label={workspace.t('ui.ws.booking.template')} class="sm:max-w-md">
			<Choice
				id="{uid}-template"
				value={form.defaultContractTemplateId ?? ''}
				options={[none, ...model.templates.map((template) => ({ value: template.id, label: template.title }))]}
				onchange={(value) => (form.defaultContractTemplateId = value || null)}
			/>
		</FormField>
	</BookingGroup>

	<BookingGroup title={workspace.t('ui.ws.booking.group.contact')}>
		<div class="grid gap-3 sm:grid-cols-2">
			<FormField id="{uid}-phone" label={workspace.t('ui.ws.booking.public_phone')}>
				<Input id="{uid}-phone" type="tel" maxlength={50} bind:value={form.publicPhone} />
			</FormField>
			<FormField id="{uid}-emails" label={workspace.t('ui.ws.booking.notify_emails')}>
				<Input id="{uid}-emails" type="email" multiple bind:value={emails} />
			</FormField>
		</div>
	</BookingGroup>

	<details class="group">
		<summary class="cursor-pointer py-3 text-sm font-medium">
			{workspace.t('ui.ws.booking.public_texts')}
		</summary>
		<div class="grid gap-3 pt-2">
			<FormField id="{uid}-intro" label={workspace.t('ui.ws.booking.intro_text')}>
				<Textarea id="{uid}-intro" rows={3} maxlength={3000} bind:value={form.introText} />
			</FormField>
			<FormField id="{uid}-policy" label={workspace.t('ui.ws.booking.cancellation_policy_text')}>
				<Textarea id="{uid}-policy" rows={3} maxlength={3000} bind:value={form.cancellationPolicyText} />
			</FormField>
			<FormField id="{uid}-privacy" label={workspace.t('ui.ws.booking.privacy_policy_url')}>
				<Input id="{uid}-privacy" type="url" bind:value={form.privacyPolicyUrl} />
			</FormField>
		</div>
	</details>
	<Button type="submit" class="justify-self-start" disabled={model.busy || slugError}>
		{workspace.t('ui.ws.booking.save')}
	</Button>
</form>
{#if model.settings}<BookingLinks settings={model.settings} slugPreview={slugError ? null : slug} />{/if}
