<script lang="ts">
	import { onMount } from 'svelte';
	import type { MediaScope } from '@clinks/domain/media';
	import type { StorageInventory, StorageTarget } from '@clinks/contracts/media-settings';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import Database from '@lucide/svelte/icons/database';

	import { Button } from '@clinks/ui/components/ui/button';
	import { formatBytes } from '#lib/features/collaboration/attachments.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { scope }: { scope: MediaScope } = $props();
	const workspace = useWorkspace();
	const t = (key: string) => workspace.t('ui.ws.media.storage.' + key);
	const label = (target: StorageTarget) => t(target === 's3' ? 'bucket' : 'postgres');
	const bytes = (size: number | null) => (size === null ? '—' : formatBytes(size, (n) => workspace.i18n.number(n)));
	const targets = ['postgres', 's3'] as const;
	const filters = ['all', 'only_postgres', 'only_bucket', 'both', 'partial'] as const;
	type Version = StorageInventory['versions'][number];
	const locationFilter = (v: Version) =>
		v.status === 'ready' ? 'both' : v.status ? 'partial' : v.source === 's3' ? 'only_bucket' : 'only_postgres';
	const opposite = (v: Version) => (v.source === 'postgres' ? 's3' : 'postgres');
	let data = $state<StorageInventory>();
	let pending = $state<StorageTarget>();
	let filter = $state<(typeof filters)[number]>('all');
	let busy = $state(false);
	let error = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let disposed = false;
	const versions = $derived(data?.versions ?? []);
	const visible = $derived(versions.filter((v) => filter === 'all' || filter === locationFilter(v)));
	function usage(target: StorageTarget) {
		let size = 0;
		const stored = versions.filter((v) => v.source === target || v.status === 'ready');
		for (const v of versions) {
			if (v.source === target) size += v.originalBytes ?? 0;
			if (target === 'postgres') size += v.captionBytes;
			for (const file of v.files) size += file[target] ?? 0;
		}
		return { size, count: stored.length };
	}
	async function refresh(change?: { target: StorageTarget; id?: string }) {
		if (busy) return;
		clearTimeout(timer);
		error = '';
		busy = true;
		try {
			const result = await workspace.mediaSettings.storage(scope, change);
			if (disposed) return;
			data = result;
			pending = undefined;
			if (change?.id) filter = 'all';
			if (result.versions.some((v) => v.status === 'queued' || v.status === 'running'))
				timer = setTimeout(() => void refresh(), 3000);
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	onMount(() => {
		void refresh();
		return () => {
			disposed = true;
			clearTimeout(timer);
		};
	});
</script>

<AccordionSection section={{ id: 'media.storage.' + scope, icon: Database, title: t('title') }}>
	<div class="grid min-w-0 gap-4 text-sm">
		{#if error}<p role="alert" class="text-destructive">{error}</p>{/if}
		{#if data}
			<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-3">
				{#each targets as target (target)}
					{@const stats = usage(target)}
					<div class="bg-muted/40 grid min-w-0 content-start gap-2 rounded-lg border p-3 [overflow-wrap:anywhere]">
						<h3 class="font-medium">{label(target)}</h3>
						{#if data.available[target]}
							<p class="text-muted-foreground">{t('versions')} · {stats.count} · {bytes(stats.size)}</p>
						{:else}<p class="text-muted-foreground">{t('unavailable')}</p>{/if}
						{#if data.active === target}<p class="text-foreground text-xs font-semibold">{t('active')}</p>
						{:else if data.available[target]}
							{#if pending === target}
								<p>{t('notice')}</p>
								<div class="flex flex-wrap gap-2">
									<Button size="sm" disabled={busy} onclick={() => refresh({ target })}>{t('confirm')}</Button>
									<Button size="sm" variant="ghost" disabled={busy} onclick={() => (pending = undefined)}>
										{workspace.t('ui.ws.cancel')}
									</Button>
								</div>
							{:else}
								<Button
									size="sm"
									class="justify-self-start"
									variant="outline"
									disabled={busy}
									onclick={() => (pending = target)}
								>
									{t('choose')}
								</Button>
							{/if}
						{/if}
					</div>
				{/each}
			</div>
			{#if versions.length}
				<p>{t('videos')} · {new Set(versions.map((v) => v.assetId)).size} · {t('versions')} · {versions.length}</p>
				<div role="group" aria-label={t('filter')} class="flex flex-wrap gap-1">
					{#each filters as value (value)}
						<Button
							size="sm"
							variant={filter === value ? 'secondary' : 'ghost'}
							aria-pressed={filter === value}
							onclick={() => (filter = value)}
						>
							{t(value)}
						</Button>
					{/each}
				</div>
				<div class="min-w-0 divide-y">
					{#each visible as v (v.id)}
						{@const target = opposite(v)}
						<details class="min-w-0 py-3 max-md:pt-0 max-md:not-open:pb-0">
							<summary class="cursor-pointer wrap-anywhere font-medium max-md:py-3">
								{v.title} <span class="text-muted-foreground font-normal">· {t(locationFilter(v))}</span>
							</summary>
							<div class="mt-3 grid min-w-0 gap-3">
								<!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling region must be reachable by keyboard) -->
								<div class="max-h-72 overflow-auto" role="region" aria-label={v.title} tabindex="0">
									<table class="w-full text-left text-xs tabular-nums">
										<thead class="bg-card sticky top-0">
											<tr>
												<th scope="col" class="py-2">{t('file')}</th>{#each targets as key (key)}<th
														scope="col"
														class="px-2 text-right"
													>
														{label(key)}
													</th>{/each}
											</tr>
										</thead>
										<tbody>
											<tr>
												<th scope="row" class="py-1 font-normal">{t('original')}</th>
												{#if v.originalBytes === null}<td colspan="2" class="px-2 text-right">{t('removed')}</td>
												{:else}{#each targets as key (key)}<td class="px-2 text-right">
															{bytes(v.source === key ? v.originalBytes : null)}
														</td>{/each}{/if}
											</tr>
											{#each v.files as file (file.name)}
												<tr>
													<th scope="row" class="py-1 font-normal">{file.name}</th>
													{#each targets as key (key)}<td class="px-2 text-right whitespace-nowrap">
															{bytes(file[key])}
														</td>{/each}
												</tr>
											{/each}
											{#if v.captionBytes}<tr>
													<th scope="row" class="py-1 font-normal">{t('captions')}</th><td class="px-2 text-right">
														{bytes(v.captionBytes)}
													</td><td class="px-2 text-right">—</td>
												</tr>{/if}
										</tbody>
									</table>
								</div>
								<p role="status">
									{#if v.status === 'running'}{t('running')} · {v.completed} / {v.total}{:else if v.status === 'queued'}{t(
											'pending',
										)}{:else if v.status === 'failed'}{t('failed')}{:else if v.status === 'ready'}{t('both')}{/if}
								</p>
								{#if (!v.status || v.status === 'failed') && data.available[target] && data.available[v.source]}
									<Button
										class="justify-self-start"
										size="sm"
										variant="outline"
										disabled={busy}
										onclick={() => refresh({ target, id: v.id })}
									>
										{t(v.status === 'failed' ? 'resume' : target === 's3' ? 'copy_bucket' : 'copy_postgres')}
									</Button>
								{/if}
							</div>
						</details>
					{:else}<p>{t('none')}</p>{/each}
				</div>
			{:else}<p class="text-muted-foreground">{t('empty')}</p>{/if}
		{:else if busy}<p role="status">{t('busy')}</p>{/if}
		<Button size="sm" variant="ghost" class="justify-self-start" disabled={busy} onclick={() => refresh()}>
			{t('refresh')}
		</Button>
	</div>
</AccordionSection>
