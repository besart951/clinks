<script lang="ts">
	import DangerZone from '#lib/components/common/DangerZone.svelte';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import Download from '@lucide/svelte/icons/download';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import Database from '@lucide/svelte/icons/database';
	import UserMinus from '@lucide/svelte/icons/user-minus';

	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { PrivacyModel } from '#lib/features/settings/privacy.svelte';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new PrivacyModel(workspace);
	let deleteOpen = $state(false);

	async function remove(event: SubmitEvent) {
		event.preventDefault();
		if (await model.deleteAccount()) await navigate('/login');
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.privacy')} · CLinks</title></svelte:head>

<PageHeader title={workspace.t('ui.ws.settings.privacy')} about={workspace.t('ui.ws.privacy.text')} />
<div class="grid min-w-0 gap-3">
	<AccordionSection section={{ id: 'privacy.hosting', icon: Database, title: workspace.t('ui.ws.privacy.hosting') }}>
		<div class="text-muted-foreground space-y-1 text-sm">
			<p>{workspace.t('ui.ws.privacy.hosting_text')}</p>
			<p>{workspace.t('ui.ws.privacy.health_text')}</p>
		</div>
	</AccordionSection>
	{#if workspace.session.can('settings.manage')}
		<AccordionSection section={{ id: 'privacy.export', icon: Download, title: workspace.t('ui.ws.privacy.export') }}>
			<p class="text-muted-foreground mb-3 text-sm">
				{workspace.t('ui.ws.privacy.export_text')}
			</p>
			<div>
				<Button variant="outline" disabled={model.busy} onclick={() => model.exportData()}>
					<Download class="size-4" />{workspace.t('ui.ws.privacy.export_button')}
				</Button>
			</div>
		</AccordionSection>
	{/if}
	{#if model.canDelete}
		<DangerZone
			zone={{
				title: workspace.t('ui.ws.privacy.delete'),
				description: workspace.t('ui.ws.privacy.delete_text'),
				action: workspace.t('ui.ws.privacy.delete_button'),
			}}
			onaction={() => (deleteOpen = true)}
		/>
	{:else}
		<AccordionSection section={{ id: 'privacy.delete', icon: UserMinus, title: workspace.t('ui.ws.privacy.delete') }}>
			<p class="text-muted-foreground mb-3 text-sm">
				{workspace.t('ui.ws.privacy.delete_request_text')}
			</p>
			<div>
				<Button variant="outline" href={href('/help')}>{workspace.t('ui.ws.privacy.delete_request_button')}</Button>
			</div>
		</AccordionSection>
	{/if}
</div>

<Dialog.Root bind:open={deleteOpen}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.privacy.delete_confirm_title')}</Dialog.Title><Dialog.Description>
				{workspace.t('ui.ws.privacy.delete_confirm_text')}
			</Dialog.Description>
		</Dialog.Header>
		<form id="delete-form" onsubmit={remove}>
			<FormField id="del-password" label={workspace.t('ui.password')} feedback={{ error: model.fields.password }}>
				<PasswordInput id="del-password" autocomplete="current-password" bind:value={model.password} />
			</FormField>
		</form>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (deleteOpen = false)}>{workspace.t('ui.ws.cancel')}</Button><Button
				type="submit"
				form="delete-form"
				variant="destructive"
				disabled={!model.password || model.busy}
			>
				{workspace.t('ui.ws.privacy.delete_button')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
