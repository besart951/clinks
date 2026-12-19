<script lang="ts">
	import type { MailSettingsView } from '@clinks/contracts/mail';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { settings }: { settings: MailSettingsView } = $props();
	const workspace = useWorkspace();
	const business = $derived(
		settings.senders.find((entry) => entry.kind === 'business' && entry.isDefault) ??
			settings.senders.find((entry) => entry.kind === 'business'),
	);
	const failing = $derived(settings.domains.filter((domain) => domain.status === 'failing').length);
	const pending = $derived(settings.domains.filter((domain) => domain.status === 'pending').length);
</script>

<dl
	class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]"
	aria-label={workspace.t('ui.ws.mail_settings.overview')}
>
	<div class="flex flex-wrap items-center gap-2">
		<dt class="text-muted-foreground">{workspace.t('ui.ws.mail_settings.overview_delivery')}</dt>
		<dd class="font-medium">
			{workspace.t(
				business?.active && settings.relay ? 'ui.ws.mail_settings.overview_own_domain' : 'ui.ws.mail_settings.fallback',
			)}
		</dd>
	</div>
	{#if failing || pending}
		<div class="flex flex-wrap items-center gap-2">
			<dt class="text-muted-foreground">{workspace.t('ui.ws.mail_settings.nav_domains')}</dt>
			{#if failing}<dd>
					<StatusBadge tone="danger" label={workspace.t('ui.ws.mail_settings.status_failing') + ' · ' + failing} />
				</dd>{/if}
			{#if pending}<dd>
					<StatusBadge tone="neutral" label={workspace.t('ui.ws.mail_settings.status_pending') + ' · ' + pending} />
				</dd>{/if}
		</div>
	{/if}
</dl>
