<script lang="ts">
	import type { EditorialIndex, EditorialKind } from '@clinks/contracts/media-editorial';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import Film from '@lucide/svelte/icons/film';
	let {
		rows,
		kind,
		current,
		choose,
	}: { rows: EditorialIndex['records']; kind: EditorialKind; current?: string; choose: (key: string) => void } =
		$props();
	const workspace = useWorkspace();
	const items = $derived(rows.filter((row) => row.kind === kind));
	const uid = $props.id();
</script>

{#if items.length}
	<section aria-labelledby={uid} class="grid min-w-0 gap-2">
		<h2 id={uid} class="flex items-center gap-2 text-sm font-semibold">
			{#if kind === 'playlist'}<ListVideo class="size-4" aria-hidden="true" />{workspace.t(
					'ui.ws.studio.playlists',
				)}{:else}<Film class="size-4" aria-hidden="true" />{workspace.t('ui.ws.editorial.contents')}{/if}
			<span class="text-muted-foreground font-normal">{items.length}</span>
		</h2>
		<ul
			class="grid grid-flow-col auto-cols-[min(83%,17rem)] min-w-0 gap-3 overflow-x-auto p-1 pb-2 lg:auto-cols-[calc((100%-2.25rem)/4)]"
		>
			{#each items as r (r.id)}
				{@const access = [
					r.personalEligible ? 'personal' : '',
					r.publicListing ? (r.freePlayback ? 'public' : 'listed') : '',
					r.packageEligible ? 'paid' : '',
				].filter(Boolean)}
				<li class="min-w-0">
					<button
						type="button"
						class="relative isolate flex w-full min-w-0 aspect-[2/1] min-h-28 flex-col items-start justify-between gap-4 overflow-hidden rounded-xl bg-slate-800 p-3 text-left text-white transition hover:brightness-110 aria-[current=true]:ring-2 aria-[current=true]:ring-primary aria-[current=true]:ring-offset-2 ring-offset-background"
						aria-current={current === r.id ? 'true' : undefined}
						onclick={() => choose(kind + '/' + r.id)}
					>
						{#if r.cover}<img src={r.cover} class="absolute inset-0 -z-20 size-full object-cover" alt="" />{:else}<Film
								aria-hidden="true"
								class="absolute -right-3 -bottom-5 -z-20 size-32 text-white/10"
							/>{/if}
						<span class="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/10 to-transparent"></span>
						<span class="flex w-full flex-wrap items-start gap-1 text-xs font-medium">
							{#each access.length ? access : ['private'] as key (key)}<span
									class="rounded-md bg-white/95 text-slate-800 px-2 py-1"
								>
									{workspace.t('ui.ws.studio.' + key)}
								</span>{/each}
							{#if kind === 'playlist'}<span
									class="ms-auto inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-1"
								>
									<ListVideo class="size-3.5" aria-hidden="true" />{r.count}
								</span>{/if}
						</span>
						<span class="grid w-full min-w-0">
							<span class="line-clamp-2 font-semibold leading-tight wrap-anywhere">{r.title}</span>
							<span class="mt-1 text-xs">
								{workspace.t(
									r.blocked
										? 'ui.ws.editorial.list_blocked'
										: r.currentVersionId && !r.unpublished
											? 'ui.ws.editorial.list_published'
											: 'ui.ws.editorial.list_draft',
								)}
							</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
