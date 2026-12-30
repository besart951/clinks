<script lang="ts">
	import { onMount } from 'svelte';
	import { newId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { loadPartyViews } from '#lib/data/parties/directory';
	import type { EditablePlan } from '#lib/data/media/assignments';
	let { playlistId, version, title }: { playlistId: string; version: string; title: string } = $props();
	const workspace = useWorkspace();
	const t = (key: string) => workspace.t('ui.ws.physio_studio.' + key);
	type Row = EditablePlan & { name: string; checked: boolean; result: string };
	let rows = $state<Row[]>([]),
		busy = $state(false),
		message = $state(''),
		cursor = $state<string>();
	async function load() {
		busy = true;
		try {
			const [parties, result] = await Promise.all([
				loadPartyViews(workspace),
				workspace.mediaAssignments.updates(playlistId, cursor),
			]);
			rows.push(
				...result.items.map((item) => ({
					...item,
					name: parties.find((p) => p.id === item.recipientId)?.name ?? '–',
					checked: false,
					result: '',
				})),
			);
			cursor = result.cursor;
		} catch (e) {
			message = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	onMount(() => {
		void load();
	});
	async function apply() {
		busy = true;
		for (const row of rows.filter((row) => row.checked)) {
			try {
				await workspace.mediaAssignments.change('physio', row.recipientId, row.planId, {
					operationId: newId<string>(),
					action: 'updatePlaylist',
					revision: row.revision,
					previous: row.previous,
					next: version,
				});
				row.result = t('updated');
				row.checked = false;
			} catch (e) {
				row.result = workspace.message(e);
			}
		}
		busy = false;
	}
</script>

<div class="grid gap-3 rounded-lg border p-3">
	<h3 class="font-medium text-sm">{t('updates')}</h3>
	{#if message}<p role="alert">{message}</p>{/if}
	{#each rows as row (row.planId + row.previous)}
		<label class="flex gap-2 items-start text-sm">
			<Checkbox disabled={busy || row.result === t('updated')} bind:checked={row.checked} />
			<span class="min-w-0 wrap-anywhere">
				<strong>{row.name}</strong> · {row.through}
				<span class="block text-xs text-muted-foreground">{t('review')} · {row.title} ({row.previous.slice(-6)})</span>
				<span class="block text-xs">{t('current')} · {title} ({version.slice(-6)})</span>
				<span role="status">{row.result}</span>
			</span>
		</label>
	{:else}{#if !busy && !message}<p class="text-sm">{t('no_plans')}</p>{/if}
	{/each}
	{#if cursor}<Button variant="outline" size="sm" disabled={busy} onclick={load}>{t('more')}</Button>{/if}
	{#if rows.length}<Button disabled={busy || !rows.some((r) => r.checked)} size="sm" onclick={apply}>
			{t('apply')} ({rows.filter((r) => r.checked).length})
		</Button>{/if}
</div>
