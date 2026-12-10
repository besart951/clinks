<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { newId } from '@clinks/domain/ids';
	import type { LibrarySettings } from '@clinks/contracts/media-settings';
	import { useWorkspace } from '#lib/workspace.svelte';

	type Category = LibrarySettings['categories'][number];

	/**
	 * The library's filter categories. A category is a group (name, filter, archive) and saves with its own button;
	 * moving one up or down saves at once.
	 */
	let {
		categories,
		onchange,
	}: { categories: Category[]; onchange: (next: Category[], label: string) => Promise<boolean> } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	/** The category open for editing, a copy until it is saved; `fresh` when it is not in the list yet. */
	let draft = $state<(Category & { fresh: boolean }) | null>(null),
		busy = $state(false);

	function add() {
		draft = { id: newId<string>(), name: '', archived: false, filterable: true, fresh: true };
	}

	function edit(entry: Category) {
		draft = draft?.id === entry.id ? null : { ...entry, fresh: false };
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!draft || busy || !draft.name.trim()) return;
		const { fresh, ...entry } = draft;
		entry.name = entry.name.trim();
		const next = fresh ? [...categories, entry] : categories.map((other) => (other.id === entry.id ? entry : other));
		busy = true;
		if (await onchange(next, entry.name)) draft = null;
		busy = false;
	}

	function move(index: number, delta: number) {
		const ordered = categories.slice();
		[ordered[index], ordered[index + delta]] = [ordered[index + delta], ordered[index]];
		return onchange(ordered, categories[index].name);
	}
</script>

{#snippet form()}
	{#if draft}
		<form class="grid min-w-0 gap-2" onsubmit={save}>
			<label class="grid min-w-0 gap-1 text-sm">
				{workspace.t('ui.ws.media.category_name')}<Input required maxlength={120} bind:value={draft.name} />
			</label>
			<label class="flex min-h-10 items-center justify-between gap-3 pe-3 text-sm">
				{workspace.t('ui.ws.media.filterable')}<Switch bind:checked={draft.filterable} />
			</label>
			{#if !draft.fresh}<label class="flex min-h-10 items-center justify-between gap-3 pe-3 text-sm">
					{workspace.t('ui.ws.media.archived')}<Switch bind:checked={draft.archived} />
				</label>{/if}
			<div class="flex flex-wrap justify-end gap-2">
				<Button type="button" variant="ghost" size="sm" onclick={() => (draft = null)}>
					{workspace.t('ui.ws.cancel')}
				</Button>
				<Button type="submit" size="sm" disabled={busy || !draft.name.trim()}>
					{workspace.t('ui.ws.media.category_save')}
				</Button>
			</div>
		</form>
	{/if}
{/snippet}

{#if categories.length > 0}<ol class="mb-3 grid gap-2">
		{#each categories as entry, i (entry.id)}<li class="grid min-w-0 gap-2 rounded-md border p-2">
				<div class="flex min-w-0 items-center gap-2">
					<button
						class="min-h-10 min-w-0 flex-1 break-words text-start text-sm font-medium"
						type="button"
						aria-expanded={draft?.id === entry.id}
						aria-controls="{uid}-{entry.id}"
						onclick={() => edit(entry)}
					>
						{entry.name}{entry.archived ? ' · ' + workspace.t('ui.ws.media.archived') : ''}
					</button>
					<Button type="button" variant="ghost" size="sm" disabled={i === 0} onclick={() => move(i, -1)}>
						{workspace.t('ui.ws.media.up')}
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={i === categories.length - 1}
						onclick={() => move(i, 1)}
					>
						{workspace.t('ui.ws.media.down')}
					</Button>
				</div>
				{#if draft?.id === entry.id}<div id="{uid}-{entry.id}">{@render form()}</div>{/if}
			</li>{/each}
	</ol>{/if}
{#if draft?.fresh}<div class="rounded-md border p-2">{@render form()}</div>{:else}<Button
		type="button"
		variant="outline"
		size="sm"
		onclick={add}
	>
		<Plus class="size-4" />{workspace.t('ui.ws.media.category_add')}
	</Button>{/if}
