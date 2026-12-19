<script lang="ts">
	import { toast } from 'svelte-sonner';
	import Copy from '@lucide/svelte/icons/copy';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { label, read }: { label: string; read: () => string | undefined } = $props();
	const workspace = useWorkspace();
	async function copy() {
		const value = read();
		if (!value?.trim()) return;
		try {
			await workspace.platform.files.copyText(value);
			toast.success(workspace.t('ui.ws.contact_detail.copied'));
		} catch {
			toast.error(workspace.t('ui.ws.contact_detail.copy_error'));
		}
	}
</script>

<button
	type="button"
	class="text-muted-foreground hover:text-foreground grid size-7 shrink-0 place-items-center rounded-md transition-opacity pointer-coarse:size-9 pointer-fine:opacity-0 group-hover/attr:opacity-100 group-focus-within/attr:opacity-100"
	aria-label={workspace.t('ui.ws.contact_detail.copy', { field: label })}
	onclick={copy}
>
	<Copy class="size-4" aria-hidden="true" />
</button>
