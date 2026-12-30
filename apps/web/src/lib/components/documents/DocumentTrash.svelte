<script lang="ts">
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import type { RemovedFile } from '#lib/data/documents/files';
	import { useWorkspace } from '#lib/workspace.svelte';
	const workspace = useWorkspace();
	let removed = $state<RemovedFile[]>([]);
	let open = $state(false),
		busy = $state(false);
	async function show() {
		busy = true;
		const tenant = workspace.session.tenantId!;
		const result = await workspace.run(async () => {
			await workspace.sync?.uploaded();
			return workspace.documentFiles.trash(tenant);
		});
		busy = false;
		if (result && workspace.session.tenantId === tenant) {
			removed = result;
			open = true;
		}
	}
	async function recover(id: string) {
		busy = true;
		const done = await workspace.run(
			async () => {
				await workspace.documentFiles.recover(id, (doc) => workspace.api.documents.restore(doc));
				return true;
			},
			{ success: 'ui.ws.documents.recovered' },
		);
		busy = false;
		if (done) {
			removed = removed.filter((row) => row.id !== id);
			if (!removed.length) open = false;
		}
	}
</script>

<Button variant="ghost" class="w-full justify-start" disabled={busy} onclick={show}>
	<Trash2 />{workspace.t('ui.ws.documents.trash')}
</Button>
<Dialog.Root bind:open>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')}>
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.documents.trash')}</Dialog.Title>
			<Dialog.Description>{workspace.t('ui.ws.documents.trash_hint')}</Dialog.Description>
		</Dialog.Header>
		<ul class="max-h-[55dvh] divide-y overflow-y-auto">
			{#each removed as file (file.id)}
				<li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
					<span class="min-w-0 wrap-anywhere">{file.name}</span>
					<Button variant="outline" disabled={busy} onclick={() => recover(file.id)}>
						{workspace.t('ui.ws.documents.recover')}
					</Button>
				</li>
			{:else}
				<li class="text-muted-foreground text-sm">{workspace.t('ui.ws.documents.trash_empty')}</li>
			{/each}
		</ul>
	</Dialog.Content>
</Dialog.Root>
