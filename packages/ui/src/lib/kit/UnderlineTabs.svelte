<script lang="ts" module>
	export interface UnderlineTab {
		value: string;
		label: string;
		count?: string | number;
	}
</script>

<script lang="ts">
	/**
	 * Tabs as an underlined row (ARIA tabs pattern) for switching content within a page; page navigation uses
	 * `SectionNav`. One tab stop, the arrow keys, Home and End move between tabs and select them. The row never wraps:
	 * it scrolls with faded edges. `label` names the row for screen readers.
	 */
	let { tabs, value = $bindable(), label }: { tabs: UnderlineTab[]; value: string; label: string } = $props();
	let row = $state<HTMLElement>();
	// DOM work only: a selected tab beyond the edge of a narrow row scrolls into view.
	$effect(() => {
		void value;
		row?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});
	// The tab that takes focus: the selected one, else the first, so the row never drops out of the tab order.
	const focusable = $derived(tabs.some((tab) => tab.value === value) ? value : tabs[0]?.value);

	function keydown(event: KeyboardEvent, index: number) {
		const last = tabs.length - 1;
		const next =
			event.key === 'ArrowRight'
				? (index + 1) % tabs.length
				: event.key === 'ArrowLeft'
					? (index - 1 + tabs.length) % tabs.length
					: event.key === 'Home'
						? 0
						: event.key === 'End'
							? last
							: -1;
		if (next < 0) return;
		event.preventDefault();
		value = tabs[next].value;
		const row = (event.currentTarget as HTMLElement).parentElement;
		row?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
	}
</script>

<div bind:this={row} class="scroll-fade-inline mb-4 gap-1 border-b" role="tablist" aria-label={label}>
	{#each tabs as tab, index (tab.value)}
		<button
			type="button"
			role="tab"
			aria-selected={value === tab.value}
			tabindex={tab.value === focusable ? 0 : -1}
			class="-mb-px inline-flex h-10 max-md:h-11 max-md:mb-0 shrink-0 items-center gap-1.5 border-b-2 px-2 text-sm transition-colors {value ===
			tab.value
				? 'border-foreground text-foreground font-medium'
				: 'text-muted-foreground hover:text-foreground border-transparent'}"
			onclick={() => (value = tab.value)}
			onkeydown={(event) => keydown(event, index)}
		>
			{tab.label}
			{#if tab.count !== undefined}<span class="bg-muted rounded px-1.5 text-[11px] font-normal tabular-nums">
					{tab.count}
				</span>{/if}
		</button>
	{/each}
</div>
