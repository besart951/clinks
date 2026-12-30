<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import { page } from '$app/state';

	import { bookingLinks } from '#lib/features/booking/embed';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';

	import BookingLinks from './BookingLinks.svelte';
	import BookingRules from './BookingRules.svelte';
	import BookingStatus from './BookingStatus.svelte';
	import NotifyEmails from './NotifyEmails.svelte';

	/** The practice's booking settings: rules and texts on the left, status, link and QR code beside them. */
	let {
		model,
	}: { model: Pick<BookingPractice, 'busy' | 'saveSettings' | 'setEnabled' | 'settings' | 'templates' | 'draft'> } =
		$props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const draft = $derived(model.draft!);
	const { form, slugError } = $derived(draft);
	const links = $derived(bookingLinks(page.url.href, model.settings!));
	const textMax = 3000;
	const texts = [
		['introText', 'ui.ws.booking.intro_text'],
		['cancellationPolicyText', 'ui.ws.booking.cancellation_policy_text'],
	] as const;

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (slugError) return;
		void model.saveSettings(draft.input());
	}
</script>

<form class="@container min-w-0" aria-labelledby="{uid}-title" onsubmit={save}>
	<h2 id="{uid}-title" class="sr-only">{workspace.t('ui.ws.booking.tab.options')}</h2>
	<div class="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
		<!-- First in reading order, so the phone shows status and link on top; beside the rules on wide screens. -->
		<aside class="grid min-w-0 grid-cols-1 gap-4 @4xl:sticky @4xl:top-4 @4xl:col-start-2 @4xl:row-start-1">
			<BookingStatus {model} {links} />
			<BookingLinks live={links.live} widget={links.widget} />
		</aside>

		<div class="@container grid min-w-0 grid-cols-1 gap-4 @4xl:col-start-1 @4xl:row-start-1">
			<BookingRules bind:form={draft.form} />

			<SettingsCard
				card={{
					title: workspace.t('ui.ws.booking.group.guests'),
					description: workspace.t('ui.ws.booking.group.guests_hint'),
				}}
			>
				<div class="grid gap-4">
					<label for="{uid}-birthday" class="flex min-h-11 items-center gap-3 rounded-lg border p-3 text-sm">
						<span class="min-w-0 flex-1">
							<span class="block font-medium">{workspace.t('ui.ws.booking.require_birthday')}</span>
							<span id="{uid}-birthday-hint" class="text-muted-foreground block text-xs">
								{workspace.t('ui.ws.booking.birthday_hint')}
							</span>
						</span>
						<Switch
							id="{uid}-birthday"
							checked={form.requireBirthday}
							aria-describedby="{uid}-birthday-hint"
							onCheckedChange={(on) => (form.requireBirthday = on)}
						/>
					</label>
					<div class="grid grid-cols-1 gap-3 @lg:grid-cols-2">
						<FormField id="{uid}-template" label={workspace.t('ui.ws.booking.template')}>
							<Choice
								field={{ id: `${uid}-template` }}
								value={form.defaultContractTemplateId ?? ''}
								options={[
									{ value: '', label: workspace.t('ui.ws.booking.template_none') },
									...model.templates.map((template) => ({ value: template.id, label: template.title })),
								]}
								onchange={(value) => (form.defaultContractTemplateId = value || null)}
							/>
						</FormField>
						<FormField id="{uid}-privacy" label={workspace.t('ui.ws.booking.privacy_policy_url')}>
							<Input
								id="{uid}-privacy"
								type="url"
								inputmode="url"
								placeholder="https://"
								bind:value={form.privacyPolicyUrl}
							/>
						</FormField>
					</div>
				</div>
			</SettingsCard>

			<SettingsCard
				card={{
					title: workspace.t('ui.ws.booking.public_texts'),
					description: workspace.t('ui.ws.booking.group.texts_hint'),
				}}
			>
				{#snippet actions()}
					<Button
						variant="outline"
						size="sm"
						class="pointer-coarse:min-h-11"
						href={links.live}
						target="_blank"
						rel="noopener"
					>
						<Eye aria-hidden="true" />{workspace.t('ui.ws.booking.preview_texts')}
					</Button>
				{/snippet}
				<div class="grid gap-4">
					{#each texts as [field, label] (field)}
						<div class="grid gap-1.5">
							<div class="flex items-baseline justify-between gap-3">
								<label for="{uid}-{field}" class="text-sm leading-none font-medium">{workspace.t(label)}</label>
								<span id="{uid}-{field}-count" class="text-muted-foreground text-xs tabular-nums">
									{workspace.t('ui.ws.booking.characters', { count: form[field].length, max: textMax })}
								</span>
							</div>
							<Textarea
								id="{uid}-{field}"
								rows={3}
								maxlength={textMax}
								aria-describedby="{uid}-{field}-count"
								bind:value={form[field]}
							/>
						</div>
					{/each}
				</div>
			</SettingsCard>

			<SettingsCard
				card={{
					title: workspace.t('ui.ws.booking.group.contact'),
					description: workspace.t('ui.ws.booking.group.contact_hint'),
				}}
			>
				<div class="grid grid-cols-1 gap-3 @lg:grid-cols-2">
					<FormField
						id="{uid}-phone"
						label={workspace.t('ui.ws.booking.public_phone')}
						feedback={{ hint: workspace.t('ui.ws.booking.phone_hint') }}
					>
						<Input
							id="{uid}-phone"
							type="tel"
							class="min-h-11"
							autocomplete="tel"
							maxlength={50}
							aria-describedby="{uid}-phone-hint"
							bind:value={form.publicPhone}
						/>
					</FormField>
					<FormField
						id="{uid}-emails"
						label={workspace.t('ui.ws.booking.notify_emails')}
						feedback={{ hint: workspace.t('ui.ws.booking.emails_hint') }}
					>
						<NotifyEmails id="{uid}-emails" bind:emails={form.notifyEmails} />
					</FormField>
				</div>
			</SettingsCard>

			<Button type="submit" class="min-h-11 justify-self-start" disabled={model.busy || slugError}>
				{workspace.t('ui.ws.booking.save')}
			</Button>
		</div>
	</div>
</form>
