<script lang="ts">
	import ContractList from '#lib/components/contracts/ContractList.svelte';
	import ProfileSignature from '#lib/components/contracts/ProfileSignature.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import MailAlertsCard from '#lib/components/settings/MailAlertsCard.svelte';
	import LocalePicker from '#lib/components/shell/LocalePicker.svelte';
	import { useWriteMail, type MailPreference } from '#lib/features/mail/write-mail.svelte';
	import { onMount } from 'svelte';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Upload from '@lucide/svelte/icons/upload';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Label } from '@clinks/ui/components/ui/label';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import { ProfileModel } from '#lib/features/settings/settings.svelte';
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
		model.preferences.push = on;
	}
	const user = $derived(workspace.session.user);
	let enabling = $state(false);
	let avatarInput: HTMLInputElement;
	onMount(() => {
		model.load();
		return model.sessions.connect();
	});

	function save(event: SubmitEvent) {
		event.preventDefault();
		void model.save();
	}

	function changePassword(event: SubmitEvent) {
		event.preventDefault();
		void model.changePassword();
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

<PageHeader title={workspace.t('ui.ws.settings.profile')} description={workspace.t('ui.ws.settings.profile_text')} />
<div class="space-y-6">
	{#key [workspace.session.tenantId, workspace.session.user?.id].join('/')}
		<ProfileSignature />
		<Card.Root>
			<Card.Header><Card.Title>{workspace.t('ui.ws.contract.my_employment')}</Card.Title></Card.Header><Card.Content>
				<ContractList filters={{ scope: 'hr', mine: true }} />
			</Card.Content>
		</Card.Root>
	{/key}
	<Card.Root>
		<Card.Header><Card.Title>{workspace.t('ui.ws.settings.personal')}</Card.Title></Card.Header>
		<Card.Content>
			<form class="grid gap-4 sm:grid-cols-2" onsubmit={save} novalidate>
				<div class="flex items-center gap-4 sm:col-span-2">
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
				<FormField id="pf-first" label={workspace.t('ui.ws.field.first_name')} error={model.fields.firstName}>
					<Input id="pf-first" bind:value={model.firstName} />
				</FormField>
				<FormField id="pf-last" label={workspace.t('ui.ws.field.last_name')}>
					<Input id="pf-last" bind:value={model.lastName} />
				</FormField>
				<FormField id="pf-email" label={workspace.t('ui.email')} error={model.fields.email} class="sm:col-span-2">
					<Input id="pf-email" readonly={Boolean(workspace.remote)} type="email" bind:value={model.email} />
				</FormField>
				<FormField
					id="pf-signature"
					label={workspace.t('ui.ws.settings.mail_signature')}
					hint={workspace.t('ui.ws.settings.mail_signature_hint')}
					class="sm:col-span-2"
				>
					<Textarea id="pf-signature" rows={3} maxlength={1000} bind:value={model.mailSignature} />
				</FormField>
				<fieldset class="space-y-3 sm:col-span-2">
					<legend class="mb-2 text-sm font-medium">{workspace.t('ui.ws.settings.notifications')}</legend>
					<div class="flex items-center justify-between gap-4">
						<Label for="n-app">{workspace.t('ui.ws.settings.notify_in_app')}</Label><Switch
							id="n-app"
							bind:checked={model.preferences.inApp}
						/>
					</div>
					<div class="flex items-center justify-between gap-4">
						<Label for="n-mail">{workspace.t('ui.ws.settings.notify_email')}</Label><Switch
							id="n-mail"
							bind:checked={model.preferences.email}
						/>
					</div>
					<div class="flex items-center justify-between gap-4">
						<Label for="n-push">{workspace.t('ui.ws.settings.notify_push')}</Label><Switch
							id="n-push"
							checked={model.preferences.push}
							onCheckedChange={(on) => turnPush(on)}
						/>
					</div>
					{#if pushBlocked}<p class="text-destructive text-xs" role="status">
							{workspace.t('ui.ws.settings.push_blocked')}
						</p>{/if}
					<div class="flex items-center justify-between gap-4">
						<Label for="n-digest">{workspace.t('ui.ws.settings.digest')}</Label><Choice
							id="n-digest"
							class="w-40"
							bind:value={model.preferences.digest}
							options={(['never', 'daily', 'weekly'] as const).map((digest) => ({
								value: digest,
								label: workspace.t(`ui.ws.settings.digest_${digest}`),
							}))}
						/>
					</div>
				</fieldset>
				{#if model.preferences.push && workspace.session.hasModule('mail') && workspace.session.can('mail.read')}
					<MailAlertsCard />
				{/if}
				<div class="flex justify-end sm:col-span-2">
					<Button type="submit" disabled={model.busy}>{workspace.t('ui.save')}</Button>
				</div>
			</form>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header><Card.Title>{workspace.t('ui.ws.settings.display')}</Card.Title></Card.Header>
		<Card.Content class="grid gap-4 sm:grid-cols-2">
			<FormField id="pf-locale" label={workspace.t('ui.ws.settings.language')}>
				<LocalePicker look="full" id="pf-locale" />
			</FormField>
			<FormField id="pf-theme" label={workspace.t('ui.theme')}>
				<Choice
					id="pf-theme"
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
						id="pf-mail-with"
						value={writeMail.preference}
						options={(['ask', 'clinks', 'system'] as const).map((way) => ({
							value: way,
							label: workspace.t(`ui.ws.write_mail.preference_${way}`),
						}))}
						onchange={(value) => writeMail.setPreference(value as MailPreference)}
					/>
				</FormField>
			{/if}
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header><Card.Title>{workspace.t('ui.ws.settings.security')}</Card.Title></Card.Header>
		<Card.Content class="space-y-6">
			<!-- Each field carries its «show» switch below, so the button gets its own row instead of hanging beside them. -->
			<form class="grid gap-4 sm:grid-cols-2" onsubmit={changePassword} novalidate>
				<FormField id="pw-current" label={workspace.t('ui.ws.settings.current_password')} error={model.fields.current}>
					<PasswordInput id="pw-current" autocomplete="current-password" bind:value={model.currentPassword} />
				</FormField>
				<FormField id="pw-new" label={workspace.t('ui.ws.auth.new_password')} error={model.fields.next}>
					<PasswordInput id="pw-new" autocomplete="new-password" bind:value={model.newPassword} />
				</FormField>
				<Button
					type="submit"
					variant="outline"
					class="sm:col-span-2 sm:justify-self-end"
					disabled={!model.currentPassword || !model.newPassword}
				>
					{workspace.t('ui.ws.settings.change_password')}
				</Button>
			</form>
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
							onclick={() => (workspace.remote ? (enabling = true) : model.setTwoFactor(false))}
						>
							{workspace.t('ui.ws.settings.disable')}
						</Button>{:else if !enabling}<Button onclick={async () => (enabling = await model.startTwoFactor())}>
							{workspace.t('ui.ws.settings.enable')}
						</Button>{/if}
				</div>
				{#if model.recoveryCodes.length}<p>{workspace.t('ui.ws.settings.recovery_codes')}</p>
					<pre>{model.recoveryCodes.join('\n')}</pre>{/if}
				{#if enabling}
					<form
						class="bg-muted/50 flex flex-wrap items-end gap-3 rounded-lg border p-3"
						onsubmit={confirmTwoFactor}
						novalidate
					>
						{#if !user?.twoFactorEnabled}
							<p class="text-sm sm:basis-full">
								{workspace.remote ? model.twoFactorSecret : workspace.t('ui.ws.settings.two_factor_setup')}
							</p>
						{:else if workspace.remote}
							<FormField
								id="tf-password"
								label={workspace.t('ui.ws.settings.current_password')}
								error={model.fields.password}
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
							error={model.fields.code}
							hint={workspace.remote ? undefined : workspace.t('ui.ws.auth.two_factor_demo_hint')}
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
						<li class="flex items-center gap-3 px-3 py-2 text-sm">
							<Monitor class="text-muted-foreground size-4" />
							<div class="flex-1">
								<p>{session.device}</p>
								<p class="text-muted-foreground text-xs">
									{session.location} · {workspace.i18n.relative(session.lastActiveAt)}
								</p>
							</div>
							{#if index === 0}<span class="text-xs text-emerald-600">
									{workspace.t('ui.ws.settings.this_device')}
								</span>{:else}<Button variant="ghost" size="sm" onclick={() => model.revoke(session.id)}>
									{workspace.t('ui.sign_out')}
								</Button>{/if}
						</li>
					{/each}
				</ul>
			</div>
		</Card.Content>
	</Card.Root>
</div>
