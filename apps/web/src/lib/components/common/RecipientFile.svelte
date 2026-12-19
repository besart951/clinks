<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { recipientMessage } from './recipient-message.ts';
	import { ApiError } from '#lib/data/api-error';
	import PdfPreview from '#lib/components/documents/PdfPreview.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Download from '@lucide/svelte/icons/download';
	import Eye from '@lucide/svelte/icons/eye';
	import CircleCheck from '@lucide/svelte/icons/circle-check';

	let {
		load,
		invoice = false,
		onerror,
		children,
	}: {
		load: () => Promise<File>;
		invoice?: boolean;
		onerror: (message: () => string) => void;
		children?: Snippet<[string]>;
	} = $props();
	const workspace = useWorkspace();
	let pending = $state(false);
	let preview = $state.raw<File | null>(null);
	let saved = $state('');
	let error = $state<(() => string) | null>(null);
	let trigger: HTMLElement | null = null;

	async function open(event: SubmitEvent) {
		event.preventDefault();
		if (pending) return;
		const submitter = event.submitter;
		pending = true;
		saved = '';
		error = null;
		try {
			// A link may have expired or been revoked after loading the public card.
			const file = await load();
			if (submitter?.getAttribute('value') === 'preview') {
				trigger = submitter;
				preview = file;
			} else {
				workspace.platform.files.save(file, file.name);
				saved = file.name;
			}
		} catch (failure) {
			const message = recipientMessage(workspace, failure);
			if (
				failure instanceof ApiError &&
				(failure.code === 'not_found' ||
					failure.code === 'locked' ||
					failure.serverCode === 'error.ws.invoice_link_locked')
			)
				onerror(message);
			else error = message;
		} finally {
			pending = false;
		}
	}

	function imageUrl(node: HTMLImageElement) {
		if (!preview) return;
		const url = URL.createObjectURL(preview);
		node.src = url;
		return () => URL.revokeObjectURL(url);
	}
</script>

<form onsubmit={open} aria-busy={pending} class="grid grid-cols-1 gap-3">
	{#if children}{@render children(error?.() ?? '')}{:else if error}<Alert.Root variant="destructive">
			<Alert.Description>{error()}</Alert.Description>
		</Alert.Root>{/if}
	<div class="grid grid-cols-1 gap-2 min-[420px]:grid-cols-[1fr_auto]">
		<Button class="min-h-11" type="submit" value="download" disabled={pending}>
			<Download aria-hidden="true" class="size-4" />{workspace.t(
				invoice ? 'ui.ws.invoice_link.open' : 'ui.ws.share.download',
			)}
		</Button>
		<Button class="min-h-11" variant="outline" type="submit" value="preview" disabled={pending} aria-haspopup="dialog">
			<Eye aria-hidden="true" class="size-4" />{workspace.t('ui.ws.documents.preview')}
		</Button>
	</div>
	<p role="status" class="flex items-start gap-2 text-sm empty:hidden">
		{#if pending}{workspace.t('ui.loading')}{:else if saved}<CircleCheck
				class="mt-0.5 size-4 shrink-0 text-success"
				aria-hidden="true"
			/>{workspace.t(invoice ? 'ui.ws.invoice_link.opened' : 'ui.ws.share.downloaded', { name: saved })}{/if}
	</p>
</form>

<Dialog.Root
	open={preview !== null}
	onOpenChange={(open) => {
		if (!open) preview = null;
	}}
>
	<Dialog.Content
		closeLabel={workspace.t('ui.ws.close')}
		class="sm:max-w-3xl"
		onCloseAutoFocus={(event) => {
			event.preventDefault();
			trigger?.focus();
		}}
	>
		{#if preview}
			{@const file = preview}
			<Dialog.Header class="min-w-0 pe-8 text-start">
				<Dialog.Title class="wrap-anywhere">{file.name}</Dialog.Title>
				<Dialog.Description>{workspace.t('ui.ws.documents.preview')}</Dialog.Description>
			</Dialog.Header>
			{#if file.type === 'application/pdf'}
				<PdfPreview load={async () => file} />
			{:else if /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)}
				<img {@attach imageUrl} alt={file.name} class="mx-auto max-h-[68dvh]" />
			{:else if file.type.startsWith('text/')}
				{#await file.text()}
					<p role="status">{workspace.t('ui.loading')}</p>
				{:then text}
					<pre
						class="max-h-[65dvh] overflow-y-auto rounded-lg border bg-muted/40 p-3 font-sans whitespace-pre-wrap wrap-anywhere">{text}</pre>
				{:catch}
					<p role="alert">{workspace.t('ui.ws.documents.no_preview')}</p>
				{/await}
			{:else}
				<p>{workspace.t('ui.ws.documents.no_preview')}</p>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
