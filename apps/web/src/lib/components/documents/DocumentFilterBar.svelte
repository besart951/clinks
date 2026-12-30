<script lang="ts">
	import { documentKinds } from '#lib/features/documents/document-browser.svelte';
	import type { DocumentsModel } from '#lib/features/documents/documents.svelte';
	import type { ListView } from '#lib/state/view-types';
	import { useWorkspace } from '#lib/workspace.svelte';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import ViewToggle from '#lib/components/common/ViewToggle.svelte';
	import DocumentPath from './DocumentPath.svelte';

	let {
		model,
		setView,
	}: { model: Pick<DocumentsModel, 'browser' | 'preferences' | 'dropInto'>; setView: (view: ListView) => void } =
		$props();
	const workspace = useWorkspace();
</script>

<div class="bg-card grid min-w-0 grid-cols-1 gap-3 rounded-xl border p-3 sm:p-3.5">
	<div class="flex flex-wrap items-center gap-2">
		<DocumentPath {model} />
		<div class="flex-1"></div>
		<SearchInput
			bind:value={model.browser.search}
			label={workspace.t('ui.ws.documents.search')}
			class="w-full sm:w-64"
		/>
		<ViewToggle view={model.preferences.view} onchange={setView} />
	</div>
	<div class="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
		<div class="flex flex-wrap gap-1.5" role="group" aria-label={workspace.t('ui.ws.documents.type_filter')}>
			{#each documentKinds as kind (kind)}
				<button
					type="button"
					class="bg-muted text-muted-foreground hover:text-foreground aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-foreground min-h-7 rounded-lg border border-transparent px-2.5 text-xs font-medium pointer-coarse:min-h-11"
					aria-pressed={model.browser.kind === kind}
					onclick={() => (model.browser.kind = kind)}
				>
					{workspace.t(`ui.ws.documents.type_${kind}`)}
				</button>
			{/each}
		</div>
		<p class="text-muted-foreground text-xs tabular-nums" aria-live="polite">
			{workspace.t('ui.ws.documents.summary', {
				folders: model.browser.tiles.length,
				files:
					model.browser.files.length === 1
						? workspace.t('ui.ws.documents.file_count_one')
						: workspace.t('ui.ws.documents.file_count', { count: model.browser.files.length }),
			})}
		</p>
	</div>
</div>
