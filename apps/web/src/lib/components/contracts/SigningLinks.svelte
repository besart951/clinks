<script lang="ts">
	import { onDestroy } from 'svelte';
	import { toast } from 'svelte-sonner';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import Check from '@lucide/svelte/icons/check';
	import Copy from '@lucide/svelte/icons/copy';
	import type { ContractDetail } from '#lib/data/contracts/repositories';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { record }: { record: Pick<ContractDetail, 'links' | 'signers'> } = $props();
	const workspace = useWorkspace();
	const id = $props.id();
	let copied = $state('');
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;
	let attempt = 0;
	onDestroy(() => {
		attempt++;
		clearTimeout(copiedTimer);
	});
	async function copy(url: string, fieldId: string) {
		const serial = ++attempt;
		clearTimeout(copiedTimer);
		copied = '';
		try {
			await workspace.platform.files.copyText(url);
			if (serial !== attempt) return;
			copied = fieldId;
			toast.success(workspace.t('ui.ws.contract.copied'));

			copiedTimer = setTimeout(() => (copied = ''), 2000);
		} catch {
			if (serial !== attempt) return;
			// No clipboard access: mark the link, so one key press copies it.
			const input = document.getElementById(fieldId);
			if (input instanceof HTMLInputElement) {
				input.focus();
				input.select();
			}
			toast.message(workspace.t('ui.ws.contract.copy_manual'));
		}
	}
</script>

{#each record.links as link (link.roleKey)}{@const fieldId = `${id}-${link.roleKey}`}
	<div class="grid min-w-0 gap-1">
		<label for={fieldId}>
			{workspace.t('ui.ws.contract.signing_link')} · {record.signers.find((s) => s.roleKey === link.roleKey)?.roleLabel}
		</label>
		<InputGroup.Root class="min-h-11">
			<InputGroup.Input id={fieldId} readonly value={link.url} onfocus={(event) => event.currentTarget.select()} />
			<InputGroup.Addon align="inline-end">
				<InputGroup.Button
					size="icon-sm"
					aria-label={workspace.t('ui.ws.contract.copy_signing_link')}
					title={workspace.t('ui.ws.contract.copy_signing_link')}
					onclick={() => copy(link.url, fieldId)}
				>
					{#if copied === fieldId}<Check class="size-4" aria-hidden="true" />{:else}<Copy
							class="size-4"
							aria-hidden="true"
						/>{/if}
				</InputGroup.Button>
			</InputGroup.Addon>
		</InputGroup.Root>
	</div>{/each}
