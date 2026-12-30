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
	// Follow layout changes as well as selection, including a phone rotation or wider labels.
	function followSelection(tab: HTMLButtonElement) {
		const row = tab.parentElement;
		if (!row) return;
		const reveal = () => {
			if (row.scrollWidth <= row.clientWidth) return;
			const bounds = row.getBoundingClientRect();
			if (bounds.top < 0 || bounds.bottom > document.documentElement.clientHeight) {
				// Browsers without scrollIntoView's container option would also scroll the page.
				const selected = tab.getBoundingClientRect();
				row.scrollLeft += (selected.left + selected.right - bounds.left - bounds.right) / 2;
				return;
			}
			const options = { block: 'nearest', inline: 'nearest', container: 'nearest' } as const;
			tab.scrollIntoView(options);
		};
		const observer = new ResizeObserver(reveal);
		observer.observe(row);
		for (const button of row.children) observer.observe(button);
		return () => observer.disconnect();
	}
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

<div class="scroll-fade-inline mb-4 gap-1 border-b" role="tablist" aria-label={label}>
	{#each tabs as tab, index (tab.value)}
		<button
			type="button"
			role="tab"
			{@attach value === tab.value ? followSelection : undefined}
			aria-selected={value === tab.value}
			tabindex={tab.value === focusable ? 0 : -1}
			class="relative -mb-px inline-flex h-10 max-md:h-11 max-md:mb-0 shrink-0 items-center gap-1.5 px-2 text-sm font-medium text-muted-foreground transition-colors aria-selected:text-foreground aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:border-b-2 aria-selected:after:border-current"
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
