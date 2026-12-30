<script lang="ts">
	import type { FolderId } from '@clinks/domain/ids';
	import { formatStorage } from '#lib/features/documents/size';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	import DocumentTrash from './DocumentTrash.svelte';
	let { model }: { model: Pick<DocumentsModel, 'browser' | 'catalog' | 'data'> } = $props();
	const workspace = useWorkspace(),
		uid = $props.id();
	const size = (bytes: number) => formatStorage(bytes, (value) => workspace.i18n.number(value));
	const total = $derived(model.data.usage.total);
	const capacity = $derived(model.catalog.capacity.data);
	type Row = { key: string; name: string; bytes: number; folderId?: FolderId | null };
	const rows = $derived.by(() => {
		const folders: Row[] = model.browser
			.childrenOf(null)
			.map((folder) => ({
				key: folder.id,
				name: folder.name,
				bytes: model.data.usage.byFolder.get(folder.id)?.bytes ?? 0,
				folderId: folder.id,
			}))
			.filter((row) => row.bytes > 0)
			.sort((left, right) => right.bytes - left.bytes);
		const shown = folders.slice(0, 4);
		const rest = folders.slice(4).reduce((sum, row) => sum + row.bytes, 0);
		if (rest > 0) shown.push({ key: 'other', name: workspace.t('ui.ws.documents.storage_other'), bytes: rest });
		if (model.data.usage.loose.bytes > 0)
			shown.push({
				key: 'loose',
				name: workspace.t('ui.ws.documents.storage_loose'),
				bytes: model.data.usage.loose.bytes,
				folderId: null,
			});
		return shown;
	});
	const share = (bytes: number) => (total.bytes > 0 ? bytes / total.bytes : 0);
	const percent = (bytes: number) => `${workspace.i18n.number(Math.round(share(bytes) * 100))} %`;
</script>

<section class="bg-card rounded-xl border" aria-labelledby="{uid}-title">
	<details class="group">
		<summary
			class="hover:bg-muted/50 flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden"
		>
			<span id="{uid}-title" class="text-sm font-medium">{workspace.t('ui.ws.documents.storage')}</span>
			<span class="text-muted-foreground ms-auto text-sm tabular-nums">
				{workspace.t('ui.ws.documents.storage_used', { size: size(capacity?.used ?? total.bytes) })}
			</span>
			<ChevronDown
				class="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180"
				aria-hidden="true"
			/>
		</summary>
		<div class="px-4 pb-4">
			{#if capacity}
				<p class="text-sm">
					{workspace.t('ui.ws.documents.capacity', { used: size(capacity.used), limit: size(capacity.limit) })}
				</p>
				<progress
					aria-label={workspace.t('ui.ws.documents.storage')}
					class="w-full accent-primary"
					max={Math.max(1, capacity.limit)}
					value={capacity.used}
				></progress>
				<p class="text-muted-foreground mb-2 text-xs">{workspace.t('ui.ws.documents.capacity_note')}</p>
			{:else}<p class="text-muted-foreground mb-2 text-xs">{workspace.t('ui.ws.documents.file_limit')}</p>{/if}
			<p class="text-muted-foreground text-xs tabular-nums">
				{total.files === 1
					? workspace.t('ui.ws.documents.file_count_one')
					: workspace.t('ui.ws.documents.file_count', { count: total.files })}
			</p>
			{#if rows.length > 0}
				<ul class="mt-3 grid gap-2.5" aria-label={workspace.t('ui.ws.documents.storage_by_folder')}>
					{#each rows as row (row.key)}
						<li
							title={workspace.t('ui.ws.documents.storage_share', {
								name: row.name,
								size: size(row.bytes),
								percent: percent(row.bytes),
							})}
						>
							{#snippet label()}
								<span class="flex items-baseline justify-between gap-2 text-xs">
									<span class="min-w-0 truncate">{row.name}</span>
									<span class="text-muted-foreground shrink-0 tabular-nums">{size(row.bytes)}</span>
								</span>
								<span class="bg-muted mt-1 block h-1.5 overflow-hidden rounded-full" aria-hidden="true">
									<span
										class="bg-primary block h-full min-w-1 rounded-full"
										style:width="{Math.round(share(row.bytes) * 100)}%"
									></span>
								</span>
							{/snippet}
							{#if row.folderId !== undefined}
								<button
									type="button"
									class="hover:bg-muted -mx-1.5 block w-[calc(100%+0.75rem)] rounded-md px-1.5 py-1 text-left pointer-coarse:min-h-11"
									onclick={() => model.browser.open(row.folderId ?? null)}
								>
									{@render label()}
								</button>
							{:else}
								<div class="py-1">{@render label()}</div>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-muted-foreground mt-3 text-xs">{workspace.t('ui.ws.documents.storage_empty')}</p>
			{/if}
			{#if workspace.session.can('settings.manage')}
				<a
					class="text-muted-foreground hover:text-foreground mt-3 inline-block text-xs underline underline-offset-2"
					href={href('/settings/storage')}
				>
					{workspace.t('ui.ws.documents.storage_manage')}
				</a>
			{/if}
		</div>
	</details>
</section>
{#if workspace.session.can('documents.write')}<DocumentTrash />{/if}
