<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import Forward from '@lucide/svelte/icons/forward';
	import Mailbox from '@lucide/svelte/icons/mailbox';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Send from '@lucide/svelte/icons/send';
	import MailSettingsCard from '#lib/components/settings/MailSettingsCard.svelte';

	import { Button } from '@clinks/ui/components/ui/button';
	import type { MailSettingsModel } from '#lib/features/settings/mail.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The filing address: mail sent or forwarded to it lands at the matching contact. */
	let { model, address }: { model: MailSettingsModel; address: string | null } = $props();
	const workspace = useWorkspace();
	const ways = [
		{ icon: Send, title: 'ui.ws.mail_settings.filing_bcc_title', text: 'ui.ws.mail_settings.filing_bcc' },
		{ icon: Forward, title: 'ui.ws.mail_settings.filing_forward_title', text: 'ui.ws.mail_settings.filing_forward' },
	] as const;
</script>

<MailSettingsCard
	section={{
		id: 'mail-filing',
		icon: Mailbox,
		title: workspace.t('ui.ws.mail_settings.filing'),
		description: workspace.t('ui.ws.mail_settings.filing_text'),
	}}
	status={workspace.t(address ? 'ui.ws.mail_settings.active' : 'ui.ws.mail_settings.overview_off')}
>
	{#if address}
		<div class="bg-muted/40 flex min-w-0 items-center gap-3 rounded-lg border p-3">
			<Mailbox class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
			<code class="min-w-0 flex-1 font-mono text-sm break-all">{address}</code>
			<Button
				size="sm"
				variant="outline"
				class="shrink-0 pointer-coarse:min-h-11"
				aria-label={workspace.t('ui.ws.mail_settings.copy', { what: address })}
				onclick={() => model.copy(address)}
			>
				<Copy aria-hidden="true" />{workspace.t('ui.ws.mail_settings.copy_short')}
			</Button>
		</div>
		<ul class="grid gap-2 @xl:grid-cols-2">
			{#each ways as way (way.title)}
				<li class="rounded-lg border p-3">
					<p class="flex items-center gap-2 text-sm font-medium">
						<way.icon class="text-primary size-4" aria-hidden="true" />{workspace.t(way.title)}
					</p>
					<p class="text-muted-foreground mt-1 text-sm leading-relaxed">{workspace.t(way.text)}</p>
				</li>
			{/each}
		</ul>
		<Button
			variant="outline"
			size="sm"
			class="text-destructive hover:text-destructive pointer-coarse:min-h-11"
			disabled={model.busy}
			onclick={() => model.rotateFilingAddress()}
		>
			<RefreshCw aria-hidden="true" />{workspace.t('ui.ws.mail_settings.filing_rotate')}
		</Button>
	{:else}
		<Button
			size="sm"
			disabled={model.busy}
			onclick={() => model.rotateFilingAddress()}
			class="max-md:h-auto max-md:min-h-11 max-md:w-full max-md:text-sm max-md:whitespace-normal"
		>
			<Mailbox aria-hidden="true" />{workspace.t('ui.ws.mail_settings.filing_create')}
		</Button>
	{/if}
</MailSettingsCard>
