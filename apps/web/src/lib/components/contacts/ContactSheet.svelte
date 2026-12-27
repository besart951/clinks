<script lang="ts">
	import type { Snippet } from 'svelte';
	let { children }: { children: Snippet } = $props();

	import { inlineNavigation } from '../kit/inline-navigation';
</script>

<div class="contact-sheet" data-inline-sheet {@attach inlineNavigation}>{@render children()}</div>

<style>
	:global(.dark) .contact-sheet {
		--background: #000;
		--card: #141414;
		--border: #333;
		--muted-foreground: #b5b5b5;
		--accent: #262626;
		--field: #090909;
		--muted: #262626;
		background: var(--background);
	}
	@media (width >= 48rem) {
		.contact-sheet :global(header) {
			margin-block: 0.25rem 1rem;
			gap: 0.75rem;
		}
	}
	.contact-sheet :global([data-section='contact.insurance'] > [data-section-heading] > .reveal) {
		opacity: 1;
		visibility: visible;
		pointer-events: auto;
	}
	.contact-sheet :global([data-inline-field]) {
		min-height: 2.25rem;
		transition-duration: 150ms;
	}
	.contact-sheet :global([data-inline-field] > div) {
		min-width: 0;
	}
	.contact-sheet :global([data-section='contact.master'] [data-attributes]) {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: 0.75rem;
	}
	.contact-sheet :global([data-section='contact.master'] [data-attributes] > [data-inline-field]) {
		min-width: 0;
	}
	@media (width < 48rem) {
		.contact-sheet :global([data-section='contact.master'] [data-attributes]) {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	/* Both fields share the attribute list. The space left beside the sidebar determines the layout. */
	@container (width < 19rem) {
		.contact-sheet :global([data-section='contact.master'] [data-attributes] > *) {
			grid-column: 1/-1;
		}
	}
	@container (width < 42rem) {
		.contact-sheet :global([data-section='contact.master'] [data-attributes] [data-inline-field]) {
			grid-template-columns: minmax(0, 1fr) auto;
			gap: 0;
		}
		.contact-sheet :global([data-section='contact.master'] [data-attributes] [data-inline-field] > :first-child) {
			grid-column: 1/-1;
		}
		.contact-sheet :global([data-inline-field='birthday'] [data-inline-start]) {
			flex-wrap: wrap;
			row-gap: 0;
		}
		.contact-sheet :global([data-inline-field='birthday'] [data-inline-start] > span) {
			white-space: nowrap;
		}
		.contact-sheet :global([data-inline-field='birthday'][data-editing]) {
			grid-column: 1/-1;
		}
	}
	.contact-sheet :global([data-inline-field] > div:has([data-inline-start])) {
		column-gap: 0.2rem;
	}
	.contact-sheet :global([data-inline-field] > div:has([data-inline-start]) > button:not([data-inline-start])) {
		flex-shrink: 0;
	}
	@media (max-width: 22rem) {
		.contact-sheet :global([data-inline-field]:not([data-section='contact.points'] *) > div:has([data-inline-start])) {
			flex-wrap: wrap;
		}
		.contact-sheet :global([data-inline-field]:not([data-section='contact.points'] *) [data-inline-start]) {
			flex-basis: 6rem;
		}
	}
</style>
