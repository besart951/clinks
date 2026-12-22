<script lang="ts">
	import { regions } from '@clinks/contracts/media-editorial';
	import { tick } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import Chip from '#lib/components/common/Chip.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		value,
		suggestions,
		onchange,
	}: { value?: string; suggestions: string[]; onchange: (value: string | undefined) => void } = $props();
	const workspace = useWorkspace();
	const label = $derived(workspace.t('ui.ws.editorial.body_region'));
	const uid = $props.id();
	let editing = $state<string | null>(null),
		query = $state('');
	const selected = $derived(regions([value]));
	const rest = $derived(selected.filter((v) => v !== editing));
	const key = (v: string) => v.trim().toLocaleLowerCase();
	const matches = $derived(
		suggestions.filter((v) => !rest.some((r) => key(r) === key(v)) && key(v).includes(key(query))).slice(0, 10),
	);
	function joined(input: string) {
		const unique = new Map(rest.map((v) => [key(v), v]));
		for (const region of regions([input]))
			if (!unique.has(key(region))) unique.set(key(region), suggestions.find((v) => key(v) === key(region)) ?? region);
		return [...unique.values()].join(', ');
	}
	async function open(region = '') {
		editing = region;
		query = region;
		await tick();
		document.getElementById(uid)?.focus();
	}
	function commit(input: string) {
		if (editing === null) return;
		if (joined(input).length > 240) return;
		if (input.trim()) onchange(joined(input));
		editing = null;
	}
</script>

<div class="grid min-w-0 gap-2">
	<div class="flex min-w-0 flex-wrap items-center gap-1.5">
		{#each selected as region (region)}
			<Chip
				open={{ label: workspace.t('ui.ws.editorial.chip_edit', { label, value: region }), run: () => open(region) }}
				remove={{
					label: workspace.t('ui.ws.editorial.chip_remove', { label: region }),
					run: () => onchange(selected.filter((v) => v !== region).join(', ') || undefined),
				}}
			>
				{region}
			</Chip>
		{/each}
		<button
			type="button"
			class="inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed px-2.5 text-xs hover:bg-muted"
			aria-label={workspace.t('ui.ws.editorial.chip_add', { label })}
			onclick={() => open()}
		>
			<Plus class="size-3" />{label}
		</button>
	</div>
	{#if editing !== null}
		<div
			class="grid gap-2"
			onfocusout={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit(query);
			}}
		>
			<div class="flex items-center gap-1">
				<Input
					id={uid}
					aria-label={label}
					bind:value={query}
					maxlength={240}
					placeholder={workspace.t('ui.ws.studio.new_region')}
					onkeydown={(e) => {
						if (e.isComposing) return;
						if (e.key === 'Escape') {
							e.preventDefault();
							editing = null;
						}
						if (e.key === 'Enter') {
							e.preventDefault();
							commit(query);
						}
					}}
				/>
				<Button
					type="button"
					size="icon-sm"
					aria-label={workspace.t('ui.ws.editorial.apply')}
					disabled={!query.trim() || joined(query).length > 240}
					onclick={() => commit(query)}
				>
					<Check />
				</Button>
			</div>
			{#if joined(query).length > 240}<p role="alert" class="text-xs text-destructive">
					{workspace.t('ui.ws.studio.region_limit')}
				</p>{/if}
			<div class="flex flex-wrap gap-1">
				{#each matches as match (match)}<Button
						type="button"
						size="sm"
						variant="secondary"
						class="h-auto max-w-full whitespace-normal wrap-anywhere"
						disabled={joined(match).length > 240}
						onmousedown={(e) => e.preventDefault()}
						onclick={() => commit(match)}
					>
						{match}
					</Button>{/each}
			</div>
		</div>
	{/if}
</div>
