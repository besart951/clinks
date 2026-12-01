<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { PatientContract } from '@clinks/contracts/physio-contracts';
	import { useWorkspace } from '#lib/workspace.svelte';
	import PdfPreview from '../documents/PdfPreview.svelte';

	let { contract }: { contract: PatientContract } = $props();
	const workspace = useWorkspace();
	let open = $state(false);
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button {...props} size="sm" variant="outline">{workspace.t('ui.ws.pdf.preview')}</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="min-w-0 sm:max-w-3xl">
		<Dialog.Header class="min-w-0 pr-8">
			<Dialog.Title class="[overflow-wrap:anywhere]">{contract.title}</Dialog.Title>
			<Dialog.Description>{workspace.t('ui.ws.pdf.preview')}</Dialog.Description>
		</Dialog.Header>
		{#if open}
			<PdfPreview load={() => workspace.physioContracts.pdf(contract)} />
		{/if}
	</Dialog.Content>
</Dialog.Root>
