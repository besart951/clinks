<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import type { PartyId } from '@clinks/domain/ids';
	import type { StoredDocument } from '@clinks/domain/documents';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Links a file to a contact, so it also shows in that contact's documents. */
	let { model }: { model: Pick<DocumentsModel, 'actions' | 'data'> } = $props();
	const workspace = useWorkspace();
	let document = $state<StoredDocument | null>(null);
	let contactId = $state<PartyId | null>(null);

	export function show(doc: StoredDocument) {
		contactId = null;
		document = doc;
	}

	async function save() {
		const contact = model.data.contacts.find((candidate) => candidate.id === contactId);
		if (document && contact) await model.actions.link(document, contact);
		document = null;
	}
</script>

<Dialog.Root open={document !== null} onOpenChange={(open) => !open && (document = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.documents.link_contact')}</Dialog.Title><Dialog.Description>
				{document?.name}
			</Dialog.Description>
		</Dialog.Header>
		<ContactPicker bind:value={contactId} contacts={model.data.contacts} field={{ allowEmpty: false }} />
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (document = null)}>{workspace.t('ui.ws.cancel')}</Button><Button
				disabled={!contactId}
				onclick={save}
			>
				{workspace.t('ui.ws.documents.link')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
