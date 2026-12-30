<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import FileText from '@lucide/svelte/icons/file-text';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { recipientMessage } from '#lib/components/common/recipient-message';
	import RecipientFile from '#lib/components/common/RecipientFile.svelte';

	import Link2Off from '@lucide/svelte/icons/link-2-off';

	import { Input } from '@clinks/ui/components/ui/input';
	import FormField from '#lib/components/common/FormField.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import type { InvoiceLinkDetails } from '@clinks/contracts/finance';
	import { useWorkspace } from '#lib/workspace.svelte';

	// The recipient's side of a secure invoice link: no account, only the postcode of the billing address.
	const workspace = useWorkspace();
	const token = page.params.token ?? '';
	let details = $state<InvoiceLinkDetails | null>(null);
	let fatal = $state<(() => string) | null>(null);
	let postcode = $state('');

	const title = $derived(
		details
			? details.kind === 'reminder'
				? workspace.t('ui.ws.invoice_link.title_reminder', { level: details.level ?? 1, number: details.number })
				: workspace.t('ui.ws.invoice_link.title', { number: details.number })
			: fatal
				? workspace.t('ui.ws.share.unavailable')
				: 'CLinks',
	);

	onMount(async () => {
		try {
			details = await workspace.invoiceDelivery.linkDetails(token);
		} catch (failure) {
			fatal = recipientMessage(workspace, failure);
		}
	});

	function failed(message: () => string) {
		details = null;
		fatal = message;
	}
</script>

<PublicCard
	icon={fatal ? Link2Off : FileText}
	{title}
	description={details ? workspace.t('ui.ws.invoice_link.text', { tenant: details.tenantName }) : ''}
>
	{#if fatal}
		<Alert.Root variant="destructive"><Alert.Description>{fatal()}</Alert.Description></Alert.Root>
	{:else if !details}
		<SkeletonRows rows={2} />
	{:else}
		<RecipientFile invoice load={() => workspace.invoiceDelivery.open(token, postcode)} onerror={failed}>
			{#snippet children(error)}
				<FormField
					id="link-postcode"
					label={workspace.t('ui.ws.invoice_link.postcode')}
					feedback={{ error: error || undefined }}
				>
					<Input
						id="link-postcode"
						class="min-h-11"
						autocomplete="postal-code"
						inputmode="text"
						maxlength={12}
						required
						aria-invalid={error ? 'true' : undefined}
						aria-describedby={error ? 'link-postcode-error' : undefined}
						bind:value={postcode}
					/>
				</FormField>
			{/snippet}
		</RecipientFile>
		<p class="text-muted-foreground flex items-start gap-2 border-t pt-3 text-xs leading-5">
			<ShieldCheck class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
			<span>
				{workspace.t('ui.ws.invoice_link.valid_until', { date: workspace.i18n.date(details.expiresAt) })}
				{workspace.t('ui.ws.invoice_link.questions', { tenant: details.tenantName })}
			</span>
		</p>
	{/if}
</PublicCard>
