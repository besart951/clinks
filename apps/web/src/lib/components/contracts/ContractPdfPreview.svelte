<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import PdfPreview from '../documents/PdfPreview.svelte';

	let { title, load }: { title: string; load: () => Promise<Blob> } = $props();
	const workspace = useWorkspace();
	let open = $state(false);
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				size="sm"
				variant="outline"
				class="h-auto min-h-9 max-w-full grow py-1.5 whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
			>
				<Eye aria-hidden="true" />{workspace.t('ui.ws.pdf.preview')}
			</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="min-w-0 sm:max-w-3xl">
		<Dialog.Header class="min-w-0 pr-8">
			<Dialog.Title class="[overflow-wrap:anywhere]">{title}</Dialog.Title>
			<Dialog.Description>{workspace.t('ui.ws.pdf.preview')}</Dialog.Description>
		</Dialog.Header>
		{#if open}
			<PdfPreview {load} />
		{/if}
	</Dialog.Content>
</Dialog.Root>
