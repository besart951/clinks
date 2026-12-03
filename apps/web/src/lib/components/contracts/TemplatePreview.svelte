<script lang="ts" module>
	import type { PreviewLine } from '#lib/features/contracts/template-preview';

	// One request per template version, shared by the list and the wizard.
	const loaded = new Map<string, Promise<PreviewLine[]>>();
</script>

<script lang="ts">
	import FileText from '@lucide/svelte/icons/file-text';
	import FileSignature from '@lucide/svelte/icons/file-signature';
	import { previewLines } from '#lib/features/contracts/template-preview';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A template's first page in miniature: its opening lines on paper, or a form sheet for a PDF template. */
	let { template }: { template: { id: string; kind: 'editor' | 'pdf_overlay'; currentVersionId: string | null } } =
		$props();
	const workspace = useWorkspace();

	function lines(): Promise<PreviewLine[]> {
		const key = `${template.id}:${template.currentVersionId}`;
		let request = loaded.get(key);
		if (!request) {
			request = workspace.contractTemplatesRepo
				.get(template.id)
				.then((detail) => previewLines(detail.version?.documentJson))
				.catch(() => []);
			loaded.set(key, request);
		}
		return request;
	}
</script>

<!-- Decorative: the card's title names the template. -->
<div class="bg-muted/60 grid aspect-[4/3] place-items-center overflow-hidden border-b p-3" aria-hidden="true">
	<div class="h-full w-[72%] translate-y-3 overflow-hidden rounded-t-sm bg-white px-3 pt-3 text-neutral-800 shadow-md">
		{#if template.kind === 'pdf_overlay'}
			<div class="grid h-full place-items-center text-neutral-400"><FileSignature class="size-8" /></div>
		{:else}
			{#await lines()}
				<div class="grid gap-1.5">
					{#each [70, 100, 92, 96, 60] as width (width)}<span class="h-1 rounded bg-neutral-200" style:width="{width}%"
						></span>{/each}
				</div>
			{:then rows}
				{#if rows.length}
					{#each rows as row, index (index)}<p
							class="truncate text-[6px] leading-[1.7] {row.heading || index === 0 ? 'text-[7px] font-semibold' : ''}"
						>
							{row.text}
						</p>{/each}
					<!-- The rest of the page as grey lines, so a short template still reads as a document. -->
					<div class="mt-1.5 grid gap-1.5">
						{#each [100, 94, 99, 88, 97, 62] as width (width)}<span
								class="h-[3px] rounded bg-neutral-200"
								style:width="{width}%"
							></span>{/each}
					</div>
				{:else}<div class="grid h-full place-items-center text-neutral-300"><FileText class="size-8" /></div>{/if}
			{/await}
		{/if}
	</div>
</div>
