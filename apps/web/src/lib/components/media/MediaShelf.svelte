<script lang="ts">
	import type { EditorialCard } from '#lib/features/media/editorial-entry';
	import { Input } from '@clinks/ui/components/ui/input';
	import type { EditorialIndex, EditorialKind } from '@clinks/contracts/media-editorial';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import Film from '@lucide/svelte/icons/film';
	let {
		rows,
		kind,
		current,
		choose,
	}: {
		rows: EditorialIndex['records'];
		kind: EditorialKind;
		current?: { id: string; card?: EditorialCard };
		choose: (key: string, focus?: string) => void;
	} = $props();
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
				{@const active = current?.id === r.id}
				{@const edit = active ? current?.card : undefined}
				{@const titleId = uid + '-' + r.id}
				<li
					class="relative isolate flex w-full min-w-0 aspect-[2/1] min-h-32 flex-col items-start justify-between gap-3 overflow-hidden rounded-xl bg-slate-800 p-3 text-left text-white ring-offset-background {active
						? 'ring-2 ring-primary ring-offset-2'
						: ''}"
				>
					<button
						type="button"
						class="absolute inset-x-0 top-0 rounded-xl hover:bg-white/5 focus-visible:ring-inset {edit
							? 'bottom-16'
							: 'bottom-0'}"
						aria-label={r.title}
						aria-current={active ? 'true' : undefined}
						onclick={() => {
							if (active) document.getElementById(titleId)?.focus();
							else choose(kind + '/' + r.id, titleId);
						}}
					></button>
					{#if r.cover}<img src={r.cover} class="absolute inset-0 -z-20 size-full object-cover" alt="" />{:else}<Film
							aria-hidden="true"
							class="absolute -right-3 -bottom-5 -z-20 size-32 text-white/10"
						/>{/if}
					<span class="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/10 to-transparent"></span>
					<span class="pointer-events-none flex w-full flex-wrap items-start gap-1 text-xs font-medium">
						{#each access.length ? access : ['private'] as key (key)}
							{#if edit && r.revision}<button
									type="button"
									class="pointer-events-auto relative rounded-md bg-white/95 text-slate-800 px-2 py-1 hover:underline"
									onclick={() => edit.show('access')}
								>
									{workspace.t('ui.ws.studio.' + key)}
								</button>{:else}<span class="rounded-md bg-white/95 text-slate-800 px-2 py-1">
									{workspace.t('ui.ws.studio.' + key)}
								</span>{/if}{/each}
						{#if kind === 'playlist' && edit && r.revision}<button
								type="button"
								class="pointer-events-auto relative ms-auto inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-1 hover:underline"
								aria-label={workspace.t('ui.ws.editorial.entries') + ' · ' + r.count}
								onclick={() => edit.show('queue')}
							>
								<ListVideo class="size-3.5" aria-hidden="true" />{r.count}
							</button>
						{:else if kind === 'playlist'}<span
								class="ms-auto inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-1"
							>
								<ListVideo class="size-3.5" aria-hidden="true" />{r.count}
							</span>{/if}
					</span>
					<span class="pointer-events-none grid w-full min-w-0">
						{#if edit}<Input
								id={titleId}
								class="pointer-events-auto relative w-full min-w-0 rounded border border-transparent bg-transparent dark:bg-transparent px-1 text-base font-semibold text-white placeholder:text-white/90 hover:border-white/60 focus:border-white focus:bg-black/40"
								value={edit.title}
								disabled={edit.busy}
								maxlength={240}
								placeholder={workspace.t(
									kind === 'playlist' ? 'ui.ws.studio.playlist_title' : 'ui.ws.editorial.title_placeholder',
								)}
								aria-label={workspace.t('ui.ws.studio.card_title')}
								oninput={(e) => edit.rename(e.currentTarget.value)}
							/>
						{:else}
							<span class="line-clamp-2 font-semibold leading-tight wrap-anywhere">{r.title}</span>{/if}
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
				</li>
			{/each}
		</ul>
	</section>
{/if}
