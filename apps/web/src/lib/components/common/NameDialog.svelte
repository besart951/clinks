<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Asks for one name: a new folder's, or a file's or folder's new one. */
	const workspace = useWorkspace();
	const formId = $props.id();
	let request = $state<{ title: string; value: string; save: (name: string) => Promise<unknown> } | null>(null);

	export function ask(title: string, value: string, save: (name: string) => Promise<unknown>) {
		request = { title, value, save };
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!request || !request.value.trim()) return;
		await request.save(request.value);
		request = null;
	}
</script>

<Dialog.Root open={request !== null} onOpenChange={(open) => !open && (request = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-sm">
		{#if request}
			<Dialog.Header><Dialog.Title>{request.title}</Dialog.Title></Dialog.Header>
			<form id={formId} onsubmit={submit}>
				<Input bind:value={request.value} aria-label={workspace.t('ui.ws.contacts.name')} />
			</form>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => (request = null)}>{workspace.t('ui.ws.cancel')}</Button><Button
					type="submit"
					form={formId}
				>
					{workspace.t('ui.save')}
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
