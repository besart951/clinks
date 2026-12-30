<script lang="ts">
	import Clock3 from '@lucide/svelte/icons/clock-3';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Link2Off from '@lucide/svelte/icons/link-2-off';

	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Newspaper from '@lucide/svelte/icons/newspaper';
	import MailCheck from '@lucide/svelte/icons/mail-check';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { Input } from '@clinks/ui/components/ui/input';
	import FormField from '#lib/components/common/FormField.svelte';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import { SignUpModel } from '#lib/features/newsletter/sign-up.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	// A practice's public newsletter sign-up; double opt-in: nothing is added before the mail's link is clicked.
	const workspace = useWorkspace();
	const model = new SignUpModel(workspace, page.params.token ?? '');
	onMount(() => void model.load());

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void model.submit();
	}
</script>

<PublicCard
	icon={model.fatal ? Link2Off : model.sent ? MailCheck : Newspaper}
	title={model.fatal
		? workspace.t('ui.ws.newsletter_forms.title')
		: model.sent
			? workspace.t('ui.ws.newsletter_public.check_mail')
			: (model.form?.title ?? 'CLinks')}
	description={model.fatal
		? ''
		: model.sent
			? workspace.t('ui.ws.newsletter_public.check_mail_text', { email: model.value.email })
			: model.form
				? model.form.intro || workspace.t('ui.ws.newsletter_public.intro', { tenant: model.form.tenantName })
				: ''}
>
	{#if model.fatal}
		<Alert.Root variant="destructive"><Alert.Description>{model.fatal}</Alert.Description></Alert.Root>
	{:else if !model.form}
		<SkeletonRows rows={3} />
	{:else if model.sent}
		<p class="flex items-start gap-2 text-sm" role="status">
			<Clock3 aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-muted-foreground" />{workspace.t(
				'ui.ws.newsletter_public.expires',
			)}
		</p>
		{#if model.demoLink}
			<a
				class="inline-flex min-h-11 items-center rounded-lg border px-3 py-2 text-sm font-medium text-foreground underline-offset-4 hover:underline"
				href={href(model.demoLink)}
			>
				{workspace.t('ui.ws.newsletter_public.demo_link')}
			</a>
		{/if}
	{:else}
		<form class="grid grid-cols-1 gap-3 [&_input]:min-h-11" onsubmit={submit} aria-busy={model.busy}>
			{#if model.fields.form}<Alert.Root variant="destructive">
					<Alert.Description>{model.fields.form}</Alert.Description>
				</Alert.Root>{/if}
			<div class="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
				<FormField
					id="nl-first"
					label={workspace.t('ui.ws.newsletter_public.first_name')}
					feedback={{ error: model.fields.firstName }}
				>
					<Input id="nl-first" autocomplete="given-name" bind:value={model.value.firstName} />
				</FormField>
				<FormField
					id="nl-last"
					label={workspace.t('ui.ws.newsletter_public.last_name')}
					feedback={{ error: model.fields.lastName }}
				>
					<Input id="nl-last" autocomplete="family-name" bind:value={model.value.lastName} />
				</FormField>
			</div>
			<FormField
				id="nl-email"
				label={workspace.t('ui.ws.newsletter_public.email')}
				feedback={{ error: model.fields.email }}
			>
				<Input
					id="nl-email"
					type="email"
					autocomplete="email"
					spellcheck="false"
					enterkeyhint="done"
					required
					aria-invalid={model.fields.email ? 'true' : undefined}
					bind:value={model.value.email}
				/>
			</FormField>
			<!-- Bots fill in every field; people never see this one. -->
			<div class="sr-only" aria-hidden="true">
				<label for="nl-website">Website</label>
				<input id="nl-website" tabindex="-1" autocomplete="off" bind:value={model.value.website} />
			</div>
			<label
				class="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-aria-invalid:border-destructive"
			>
				<Checkbox
					bind:checked={model.agreed}
					onCheckedChange={(checked) => {
						if (checked) delete model.fields.consent;
					}}
					class="mt-0.5 size-5"
					aria-invalid={model.consentError ? 'true' : undefined}
					aria-describedby={model.consentError ? 'nl-consent-error' : undefined}
				/>
				<span>{model.form.consentText}</span>
			</label>
			{#if model.consentError}<p role="alert" id="nl-consent-error" class="text-destructive text-sm">
					{model.consentError}
				</p>{/if}
			<Button type="submit" class="min-h-11 w-full" disabled={model.busy}>
				{workspace.t('ui.ws.newsletter_public.submit')}
			</Button>
			<p class="text-muted-foreground flex items-start gap-2 border-t pt-3 text-xs leading-5">
				<ShieldCheck aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
				{workspace.t('ui.ws.newsletter_public.privacy', { tenant: model.form.tenantName })}
			</p>
		</form>
	{/if}
</PublicCard>
