<script lang="ts" module>
	export interface SegmentedOption {
		value: string;
		label: string;
		/** A colour dot before the label (a Tailwind background class); the label still names the choice. */
		dot?: string;
	}

	export interface SegmentedGroup {
		legend: string;
		options: SegmentedOption[];
		/** `segments`: one track of equal parts; `chips`: separate pills that wrap. */
		look?: 'segments' | 'chips';
		/** An id for the fieldset, e.g. for tests or a label elsewhere. */
		id?: string;
		disabled?: boolean;
	}
</script>

<script lang="ts">
	/**
	 * One choice out of a few short options, all visible at once: real radio inputs in a fieldset, so the arrow keys
	 * and the group's name come from the browser. Each option's label is the visible segment or chip.
	 */
	let {
		group,
		value = $bindable(''),
		onchange,
	}: { group: SegmentedGroup; value?: string; onchange?: (value: string) => void } = $props();
	const name = $props.id();

	function choose(next: string) {
		value = next;
		onchange?.(next);
	}
</script>

<fieldset id={group.id} class="grid min-w-0 content-start" disabled={group.disabled}>
	<legend class="text-muted-foreground mb-2 text-xs font-medium">{group.legend}</legend>
	<div
		class={group.look === 'chips' ? 'flex flex-wrap gap-1.5' : 'bg-muted/60 flex flex-wrap gap-1 rounded-xl border p-1'}
	>
		{#each group.options as option (option.value)}
			<label
				class="has-[:focus-visible]:ring-ring/50 flex min-h-9 cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-medium transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:ring-[3px] pointer-coarse:min-h-11 {group.look ===
				'chips'
					? 'text-muted-foreground hover:text-foreground has-[:checked]:border-primary/50 has-[:checked]:bg-primary/10 has-[:checked]:text-foreground rounded-lg border'
					: 'text-muted-foreground hover:text-foreground flex-auto whitespace-nowrap has-[:checked]:bg-background has-[:checked]:text-foreground rounded-lg has-[:checked]:shadow-sm has-[:checked]:ring-1 has-[:checked]:ring-border'}"
			>
				<input
					type="radio"
					class="sr-only"
					{name}
					value={option.value}
					checked={value === option.value}
					onchange={() => choose(option.value)}
				/>
				{#if option.dot}<span class="size-2 shrink-0 rounded-full {option.dot}" aria-hidden="true"></span>{/if}
				<span class="min-w-0 truncate">{option.label}</span>
			</label>
		{/each}
	</div>
</fieldset>
