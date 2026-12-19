<script lang="ts">
	import { ApiError } from '#lib/data/api-error';
	import { Button } from '@clinks/ui/components/ui/button';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Link2Off from '@lucide/svelte/icons/link-2-off';

	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import MailCheck from '@lucide/svelte/icons/mail-check';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	// The link in the confirmation mail: confirms the sign-up once (a second visit says the link is used up).
	const workspace = useWorkspace();
	let tenant = $state<string | null>(null);
	let fatal = $state('');

	let inactive = $state(false);
	const token = page.params.token ?? '';
	const title = $derived(
		tenant !== null
			? 'ui.ws.newsletter_public.complete'
			: inactive
				? 'ui.ws.newsletter_public.inactive'
				: 'ui.ws.newsletter_public.confirm_title',
	);
	async function confirm() {
		fatal = '';
		try {
			tenant = (await workspace.newsletterForms.confirm(token)).tenantName;
		} catch (error) {
			inactive =
				error instanceof ApiError &&
				(error.code === 'not_found' || error.serverCode === 'error.ws.newsletter_link_invalid');
			if (!inactive) fatal = workspace.message(error);
		}
	}
	onMount(() => void confirm());
</script>

<PublicCard icon={inactive ? Link2Off : tenant !== null ? CircleCheck : MailCheck} title={workspace.t(title)}>
	{#if inactive}
		<div class="space-y-2 text-sm" role="status">
			<p>{workspace.t('error.ws.newsletter_link_invalid')}</p>
			<p class="text-muted-foreground">{workspace.t('ui.ws.newsletter_public.inactive_help')}</p>
		</div>
	{:else if fatal}
		<Alert.Root variant="destructive"><Alert.Description>{fatal}</Alert.Description></Alert.Root>
		<Button class="min-h-11 w-full" variant="outline" onclick={confirm}>
			{workspace.t('ui.ws.newsletter_public.retry')}
		</Button>
	{:else if tenant === null}
		<SkeletonRows rows={1} />
	{:else}
		<p class="text-sm" role="status">{workspace.t('ui.ws.newsletter_public.confirmed', { tenant })}</p>
	{/if}
</PublicCard>
