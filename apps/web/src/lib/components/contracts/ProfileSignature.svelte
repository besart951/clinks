<script lang="ts">
	import { onMount } from 'svelte';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { Signature } from '#lib/data/contracts/repositories';
	import SignatureEntry from './SignatureEntry.svelte';
	import { Resource } from '#lib/state/resource.svelte';
	import AsyncView from '../common/AsyncView.svelte';
	const workspace = useWorkspace(),
		signature = new Resource(workspace.db, [], () => workspace.userSignatureRepo.get());
	let busy = $state(false);
	onMount(() => signature.connect());
	async function update(v: Signature | null) {
		if (busy) return;
		busy = true;
		try {
			await workspace.run(
				async () => {
					if (v) await workspace.userSignatureRepo.set(v);
					else await workspace.userSignatureRepo.remove();
					await signature.reload();
				},
				{ success: 'ui.ws.contract.saved' },
			);
		} finally {
			busy = false;
		}
	}
</script>

<Card.Root>
	<Card.Header><Card.Title>{workspace.t('ui.ws.contract.signature')}</Card.Title></Card.Header><Card.Content>
		<AsyncView resource={signature}>
			{#snippet children(value)}<div class="flex flex-wrap items-center gap-2">
					<SignatureEntry
						{value}
						disabled={busy}
						onchange={update}
						label={workspace.t('ui.ws.contract.save_signature')}
					/>{#if value}<Button variant="outline" class="min-h-11" disabled={busy} onclick={() => update(null)}>
							{workspace.t('ui.ws.delete')}
						</Button>{/if}
				</div>{/snippet}
		</AsyncView>
	</Card.Content>
</Card.Root>
