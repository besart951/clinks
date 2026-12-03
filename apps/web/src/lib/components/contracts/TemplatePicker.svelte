<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { scopeLabel } from '#lib/features/contracts/access';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { TemplateDto } from '@clinks/contracts/contracts';
	import TemplatePreview from './TemplatePreview.svelte';

	/** Picks one template by its picture: real radios, so the arrow keys move through the cards. */
	let { templates, value, onchange }: { templates: TemplateDto[]; value: string; onchange: (id: string) => void } =
		$props();
	const workspace = useWorkspace();
	const id = $props.id();
</script>

<fieldset class="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(9rem,100%),1fr))] gap-3">
	<legend class="sr-only">{workspace.t('ui.ws.contract.choose_template')}</legend>
	{#each templates as template (template.id)}
		<label
			class="has-[:checked]:border-primary has-[:checked]:ring-primary has-[:focus-visible]:ring-ring/50 hover:bg-muted/40 relative flex cursor-pointer flex-col overflow-hidden rounded-lg border text-sm has-[:checked]:ring-1 has-[:focus-visible]:ring-[3px]"
		>
			<input
				type="radio"
				name={id}
				class="peer sr-only"
				value={template.id}
				checked={value === template.id}
				aria-labelledby="{id}-{template.id}"
				onchange={() => onchange(template.id)}
			/>
			<TemplatePreview {template} />
			<span
				class="bg-primary text-primary-foreground absolute end-2 top-2 hidden size-5 place-items-center rounded-full peer-checked:grid"
				aria-hidden="true"
			>
				<Check class="size-3.5" />
			</span>
			<span class="grid gap-0.5 p-3">
				<span id="{id}-{template.id}" class="font-medium hyphens-auto [overflow-wrap:break-word]">
					{template.title}
				</span>
				<span class="text-muted-foreground text-xs">
					{template.description || workspace.t(scopeLabel(template.scope))}
				</span>
			</span>
		</label>
	{/each}
</fieldset>
