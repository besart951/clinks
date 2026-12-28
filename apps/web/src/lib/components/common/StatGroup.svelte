<!--
	Key figures share a row when there is room for the amounts, up to four (or `max`). The group is a
	description list, so each figure's label and value stay paired for assistive technology.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		label,
		max = 4,
		wide = false,
		children,
	}: { label: string; max?: 3 | 4 | 5; wide?: boolean; children: Snippet } = $props();
</script>

<div class="stat-group mb-4 has-[dl:empty]:hidden" data-max={max} data-wide={wide}>
	<dl class="grid grid-cols-2 gap-3" aria-label={label}>
		{@render children()}
	</dl>
</div>

<style>
	.stat-group {
		container-type: inline-size;
	}
	@container (width >= 40rem) {
		[data-max='3'] dl {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		[data-max='4'] dl,
		[data-max='5'] dl {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	@container (width >= 56rem) {
		[data-max='5'] dl {
			grid-template-columns: repeat(5, minmax(0, 1fr));
		}
	}
	@container (width >= 40rem) {
		[data-max] dl:has(> :global(:last-child:nth-child(2))) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	/* Keep long financial values together down to the last cent. */
	@container (width < 52rem) {
		[data-wide='true'] dl {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@container (width < 26rem) {
		[data-wide='true'] dl {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@container (width < 17.5rem) {
		dl {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	dl > :global(:only-child) {
		grid-column: 1/-1;
	}
</style>
