<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import FileText from '@lucide/svelte/icons/file-text';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { recipientMessage } from '#lib/components/common/recipient-message';
	import RecipientFile from '#lib/components/common/RecipientFile.svelte';
	import { ApiError } from '#lib/data/api-error';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import type { SharedFileDetails } from '@clinks/contracts/documents';
	import { formatBytes } from '#lib/features/collaboration/attachments.svelte';
	import { bytesOf } from '#lib/data/data-url';
	import { useWorkspace } from '#lib/workspace.svelte';

	// The recipient's side of a «Teilen-Link»: no account, just the file until the link ends.
	const workspace = useWorkspace();
	const token = page.params.token ?? '';
	let details = $state<SharedFileDetails | null>(null);
	let fatal = $state<(() => string) | null>(null);

	onMount(async () => {
		try {
			details = await workspace.documentShares.details(token);
		} catch (failure) {
			fatal = recipientMessage(workspace, failure);
		}
	});

	function failed(message: () => string) {
		details = null;
		fatal = message;
	}
	async function openFile() {
		const file = await workspace.documentShares.open(token);
		const bytes = await bytesOf(file.url).catch(() => {
			throw new ApiError('offline', workspace.t('error.ws.offline'));
		});
		return new File([new Uint8Array(bytes)], file.name, { type: file.mimeType });
	}
</script>

<PublicCard
	icon={fatal ? Link2Off : FileText}
	title={details ? details.name : fatal ? workspace.t('ui.ws.share.unavailable') : 'CLinks'}
	description={details
		? workspace.t('ui.ws.share.text', { tenant: details.tenantName }) +
			' (' +
			formatBytes(details.size, (value) => workspace.i18n.number(value)).replaceAll(' ', '\u00a0') +
			')'
		: ''}
>
	{#if fatal}
		<Alert.Root variant="destructive"><Alert.Description>{fatal()}</Alert.Description></Alert.Root>
	{:else if !details}
		<SkeletonRows rows={2} />
	{:else}
		<RecipientFile load={openFile} onerror={failed} />
		<p class="text-muted-foreground flex items-start gap-2 border-t pt-3 text-xs leading-5">
			<ShieldCheck class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
			<span>{workspace.t('ui.ws.share.valid_until', { date: workspace.i18n.dateTime(details.expiresAt) })}</span>
		</p>
	{/if}
</PublicCard>
