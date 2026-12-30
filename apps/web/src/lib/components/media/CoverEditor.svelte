<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import FileButton from '#lib/components/common/FileButton.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { fileCover } from '#lib/platform/media-cover';
	import Camera from '@lucide/svelte/icons/camera';
	import ImageIcon from '@lucide/svelte/icons/image';
	let { cover = $bindable(), frame }: { cover?: string; frame?: () => string } = $props();
	const workspace = useWorkspace();
	let failed = $state(false),
		busy = $state(false);
	async function set(read: () => Promise<string> | string) {
		failed = false;
		busy = true;
		try {
			cover = await read();
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
	export function pending() {
		return busy;
	}
</script>

<details class="grid min-w-0 gap-2 rounded-xl border p-3">
	<summary class="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
		{#if cover}<img class="aspect-video w-20 rounded-md object-cover" src={cover} alt="" />{:else}<ImageIcon
				class="size-4"
				aria-hidden="true"
			/>{/if}
		{workspace.t('ui.ws.studio.cover')}
	</summary>
	<div class="mt-3 flex min-w-0 flex-wrap items-center gap-2">
		<FileButton
			label={workspace.t('ui.ws.studio.picture')}
			inputOptions={{ accept: 'image/jpeg,image/png' }}
			disabled={busy}
			onpick={(files) => set(() => fileCover(files[0]))}
		/>
		{#if frame}<Button type="button" variant="outline" size="sm" disabled={busy} onclick={() => frame && set(frame)}>
				<Camera />{workspace.t('ui.ws.studio.frame')}
			</Button>{/if}
		{#if cover}<Button type="button" variant="ghost" size="sm" disabled={busy} onclick={() => (cover = undefined)}>
				{workspace.t('ui.ws.studio.clear')}
			</Button>{/if}
	</div>
	<p class="mt-2 text-xs text-muted-foreground">{workspace.t('ui.ws.studio.cover_hint')}</p>
	{#if failed}<p role="alert" class="text-sm text-destructive">{workspace.t('ui.ws.studio.invalid')}</p>{/if}
</details>
