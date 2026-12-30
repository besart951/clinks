<script lang="ts">
	import PhoneLink from '#lib/components/auth/PhoneLink.svelte';
	import ContractList from '#lib/components/contracts/ContractList.svelte';
	import ProfileSignature from '#lib/components/contracts/ProfileSignature.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import MailAlertsCard from '#lib/components/settings/MailAlertsCard.svelte';
	import LocalePicker from '#lib/components/common/LocalePicker.svelte';
	import { useWriteMail, type MailPreference } from '#lib/features/mail/write-mail.svelte';
	import { onMount } from 'svelte';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Upload from '@lucide/svelte/icons/upload';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Bell from '@lucide/svelte/icons/bell';
	import FileText from '@lucide/svelte/icons/file-text';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';

	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Label } from '@clinks/ui/components/ui/label';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import { ProfileModel } from '#lib/features/settings/profile.svelte';
	import AttributeList from '#lib/components/kit/AttributeList.svelte';
	import type { NotificationPreferences } from '@clinks/domain/tenancy';
	import type { ThemeMode } from '#lib/state/theme.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const writeMail = useWriteMail();
	const model = new ProfileModel(workspace);
	/** Turning «Push» on asks the device for permission; a refusal leaves it off and says why. */
	let pushBlocked = $state(false);
	async function turnPush(on: boolean) {
		pushBlocked = false;
		if (on && !(await workspace.platform.notifier.request())) {
			pushBlocked = true;
			return;
		}
		void model.setPreferences({ push: on });
	}
	const user = $derived(workspace.session.user);
	let enabling = $state(false);
	let avatarInput: HTMLInputElement;
	onMount(() => {
		model.load();
		return model.sessions.connect();
	});

	let passwordOpen = $state(false);
	async function changePassword(event: SubmitEvent) {
		event.preventDefault();
		if (await model.changePassword()) passwordOpen = false;
	}

	async function confirmTwoFactor(event: SubmitEvent) {
		event.preventDefault();
		if (await model.setTwoFactor(!user?.twoFactorEnabled)) enabling = false;
	}

	function cancelTwoFactor() {
		enabling = false;
		model.twoFactorCode = '';
		model.twoFactorPassword = '';
		model.fields = {};
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.profile')} · CLinks</title></svelte:head>

<PageHeader title={workspace.t('ui.ws.settings.profile')} about={workspace.t('ui.ws.settings.profile_text')} />
<div class="grid min-w-0 gap-3">
	<!-- Each value saves on its own (Enter, blur or the switch), with «Rückgängig» in the confirmation. -->
	<AccordionSection
		section={{ id: 'profile.personal', icon: UserRound, title: workspace.t('ui.ws.settings.personal') }}
	>
		<div class="grid gap-2">
			<div class="flex flex-wrap items-center gap-3">
				<PersonAvatar
					person={{
						name: `${model.firstName} ${model.lastName}`,
						avatarColor: user?.avatarColor ?? '#71717a',
						avatarDataUrl: model.avatarDataUrl,
					}}
					size="lg"
				/>
				<!-- The native file field reads «Choose File · No file chosen» in the browser's language; a button instead. -->
				<input
					bind:this={avatarInput}
					id="avatar"
					type="file"
					accept="image/*"
					hidden
					onchange={(event) => model.setAvatar(event.currentTarget.files?.[0])}
				/>
				<Button type="button" variant="outline" size="sm" onclick={() => avatarInput.click()}>
					<Upload class="size-4" />{workspace.t('ui.ws.settings.change_photo')}
				</Button>
			</div>
			<AttributeList
				list={{ fields: model.personalFields() }}
				onsave={(field, value) => model.saveField(field, value)}
			/>
			<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.settings.mail_signature_hint')}</p>
		</div>
	</AccordionSection>

	<AccordionSection
		section={{ id: 'profile.notifications', icon: Bell, title: workspace.t('ui.ws.settings.notifications') }}
	>
		<div class="grid grid-cols-1 gap-3 max-md:gap-0">
			<div class="touch-target flex items-center justify-between gap-4 max-md:pe-3">
				<Label for="n-app">{workspace.t('ui.ws.settings.notify_in_app')}</Label><Switch
					id="n-app"
					checked={model.preferences.inApp}
					onCheckedChange={(inApp) => model.setPreferences({ inApp })}
				/>
			</div>
			<div class="touch-target flex items-center justify-between gap-4 max-md:pe-3">
				<Label for="n-mail">{workspace.t('ui.ws.settings.notify_email')}</Label><Switch
					id="n-mail"
					checked={model.preferences.email}
					onCheckedChange={(email) => model.setPreferences({ email })}
				/>
			</div>
			<div class="touch-target flex items-center justify-between gap-4 max-md:pe-3">
				<Label for="n-push">{workspace.t('ui.ws.settings.notify_push')}</Label><Switch
					id="n-push"
					checked={model.preferences.push}
					onCheckedChange={(on) => turnPush(on)}
				/>
			</div>
			{#if pushBlocked}<p class="text-destructive text-xs" role="status">
					{workspace.t('ui.ws.settings.push_blocked')}
				</p>{/if}
			<div class="flex items-center justify-between gap-4 max-md:mt-2 max-md:grid max-md:grid-cols-1 max-md:gap-2">
				<Label for="n-digest">{workspace.t('ui.ws.settings.digest')}</Label><Choice
					field={{ id: 'n-digest', class: 'w-full md:w-40' }}
					value={model.preferences.digest}
					options={(['never', 'daily', 'weekly'] as const).map((digest) => ({
						value: digest,
						label: workspace.t(`ui.ws.settings.digest_${digest}`),
					}))}
					onchange={(digest) => model.setPreferences({ digest: digest as NotificationPreferences['digest'] })}
				/>
			</div>
			{#if model.preferences.push && workspace.session.hasModule('mail') && workspace.session.can('mail.read')}
				<MailAlertsCard />
			{/if}
		</div>
	</AccordionSection>

	<AccordionSection section={{ id: 'profile.display', icon: Monitor, title: workspace.t('ui.ws.settings.display') }}>
		<div class="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
			<FormField id="pf-locale" label={workspace.t('ui.ws.settings.language')}>
				<LocalePicker look="full" id="pf-locale" />
			</FormField>
			<FormField id="pf-theme" label={workspace.t('ui.theme')}>
				<Choice
					field={{ id: 'pf-theme' }}
					value={workspace.theme.mode}
					options={(['system', 'light', 'dark'] as const).map((mode) => ({
						value: mode,
						label: workspace.t(`ui.theme_${mode}`),
					}))}
					onchange={(value) => workspace.theme.setMode(value as ThemeMode)}
				/>
			</FormField>
			{#if writeMail.canUseClinks}
				<FormField id="pf-mail-with" label={workspace.t('ui.ws.write_mail.preference')}>
					<Choice
						field={{ id: 'pf-mail-with' }}
						value={writeMail.preference}
						options={(['ask', 'clinks', 'system'] as const).map((way) => ({
							value: way,
							label: workspace.t(`ui.ws.write_mail.preference_${way}`),
						}))}
						onchange={(value) => writeMail.setPreference(value as MailPreference)}
					/>
				</FormField>
			{/if}
		</div>
	</AccordionSection>

	<!-- Kept for documents to sign; one's employment contracts only when there are any. -->
	{#key [workspace.session.tenantId, workspace.session.user?.id].join('/')}
		<ProfileSignature />
		<div class="employment">
			<AccordionSection
				section={{ id: 'profile.my_employment', icon: FileText, title: workspace.t('ui.ws.contract.my_employment') }}
			>
				<div>
					<ContractList filters={{ scope: 'hr', mine: true }} />
				</div>
			</AccordionSection>
		</div>
	{/key}

	<AccordionSection
		section={{ id: 'profile.security', icon: ShieldCheck, title: workspace.t('ui.ws.settings.security') }}
	>
		<div class="grid min-w-0 gap-3">
			<!-- The password opens on demand; two fields and one button, saved together. -->
			<details class="group" bind:open={passwordOpen}>
				<summary
					class="hover:bg-accent focus-visible:ring-ring flex min-h-10 w-fit cursor-pointer list-none items-center gap-2 rounded-md border px-3 text-sm font-medium outline-none focus-visible:ring-2 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden"
				>
					<KeyRound class="size-4" aria-hidden="true" />{workspace.t('ui.ws.settings.change_password')}
					<ChevronDown class="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
				</summary>
				<!-- Each field carries its «show» switch below, so the button gets its own row instead of hanging beside them. -->
				<form class="mt-4 grid gap-4 sm:grid-cols-2" onsubmit={changePassword} novalidate>
					<FormField
						id="pw-current"
						label={workspace.t('ui.ws.settings.current_password')}
						feedback={{ error: model.fields.current }}
					>
						<PasswordInput id="pw-current" autocomplete="current-password" bind:value={model.currentPassword} />
					</FormField>
					<FormField id="pw-new" label={workspace.t('ui.ws.auth.new_password')} feedback={{ error: model.fields.next }}>
						<PasswordInput id="pw-new" autocomplete="new-password" bind:value={model.newPassword} />
					</FormField>
					<Button
						type="submit"
						variant="outline"
						class="sm:col-span-2 sm:justify-self-end"
						disabled={!model.currentPassword || !model.newPassword}
					>
						{workspace.t('ui.ws.settings.save_password')}
					</Button>
				</form>
			</details>
			<div class="space-y-3 border-t pt-4">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<p class="font-medium">{workspace.t('ui.ws.settings.two_factor')}</p>
						<p class="text-muted-foreground text-sm">
							{user?.twoFactorEnabled
								? workspace.t('ui.ws.settings.two_factor_on')
								: workspace.t('ui.ws.settings.two_factor_off')}
						</p>
					</div>
					{#if user?.twoFactorEnabled}<Button
							variant="outline"
							onclick={() => (workspace.auth.remote ? (enabling = true) : model.setTwoFactor(false))}
						>
							{workspace.t('ui.ws.settings.disable')}
						</Button>{:else if !enabling}<Button onclick={async () => (enabling = await model.startTwoFactor())}>
							{workspace.t('ui.ws.settings.enable')}
						</Button>{/if}
				</div>
				{#if workspace.phones}{#key workspace.session.user?.id + '/' + workspace.session.tenantId}<PhoneLink
						/>{/key}{/if}
				{#if model.recoveryCodes.length}<p>{workspace.t('ui.ws.settings.recovery_codes')}</p>
					<pre class="whitespace-pre-wrap [overflow-wrap:anywhere]">{model.recoveryCodes.join('\n')}</pre>{/if}
				{#if enabling}
					<form
						class="bg-muted/50 flex flex-wrap items-end gap-3 rounded-lg border p-3"
						onsubmit={confirmTwoFactor}
						novalidate
					>
						{#if !user?.twoFactorEnabled}
							<p class="min-w-0 basis-full text-sm [overflow-wrap:anywhere]">
								{workspace.auth.remote ? model.twoFactorSecret : workspace.t('ui.ws.settings.two_factor_setup')}
							</p>
						{:else if workspace.auth.remote}
							<FormField
								id="tf-password"
								label={workspace.t('ui.ws.settings.current_password')}
								feedback={{ error: model.fields.password }}
							>
								<PasswordInput
									id="tf-password"
									name="password"
									autocomplete="current-password"
									required
									bind:value={model.twoFactorPassword}
								/>
							</FormField>
						{/if}
						<FormField
							id="tf-code"
							label={workspace.t('ui.ws.auth.code')}
							feedback={{
								error: model.fields.code,
								hint: workspace.auth.remote ? undefined : workspace.t('ui.ws.auth.two_factor_demo_hint'),
							}}
						>
							<Input
								id="tf-code"
								name="code"
								inputmode={user?.twoFactorEnabled ? 'text' : 'numeric'}
								autocomplete="one-time-code"
								autocorrect="off"
								autocapitalize="none"
								spellcheck={false}
								maxlength={user?.twoFactorEnabled ? 20 : 6}
								required
								bind:value={model.twoFactorCode}
							/>
						</FormField>
						<Button type="submit" disabled={model.busy}>{workspace.t('ui.ws.auth.verify_submit')}</Button>
						<Button type="button" variant="ghost" onclick={cancelTwoFactor}>{workspace.t('ui.ws.cancel')}</Button>
					</form>
				{/if}
			</div>
			<div class="space-y-2 border-t pt-4">
				<p class="font-medium">{workspace.t('ui.ws.settings.sessions')}</p>
				<ul class="divide-y rounded-lg border">
					{#each model.sessions.data ?? [] as session, index (session.id)}
						<li class="flex flex-wrap items-center gap-2 px-2 py-2 text-sm">
							<Monitor class="text-muted-foreground size-4" />
							<div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
								<p>{session.device}</p>
								<p class="text-muted-foreground text-xs">
									{session.location} · {workspace.i18n.relative(session.lastActiveAt)}
								</p>
							</div>
							{#if index === 0}<span class="text-xs text-success">
									{workspace.t('ui.ws.settings.this_device')}
								</span>{:else}<Button variant="ghost" size="sm" onclick={() => model.revoke(session.id)}>
									{workspace.t('ui.sign_out')}
								</Button>{/if}
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</AccordionSection>
</div>

<style>
	/* No employment contract yet: the section stays out (`data-contracts-empty`, see ContractList). */
	.employment:has(:global([data-contracts-empty])) {
		display: none;
	}
</style>
