<script lang="ts" module>
	export interface SectionSpec {
		/** Stable id; the open state is remembered per browser under it. */
		id: string;
		icon?: typeof ChevronDown;
		title: string;
		/** Muted summary after the title: a count, the insurance model … */
		count?: string | number;
		defaultOpen?: boolean;
		/** Open a direct link once, without overwriting the usual preference. */
		openOnEntry?: boolean;
		/**
		 * Nothing to show yet: the section starts closed, whatever was remembered, and opens with its «+» (EntrySection).
		 * Leave unset while the entries load.
		 */
		empty?: boolean;
		/** A «+» in the heading, always visible: opens the section and starts a new entry. */
		add?: { label: string; onadd: () => void };
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Plus from '@lucide/svelte/icons/plus';
	import { tick } from 'svelte';
	import { rememberSection, sectionOpen } from './section-memory';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { section, tools, children }: { section: SectionSpec; tools?: Snippet; children: Snippet } = $props();

	const preferences = useWorkspace().platform.preferences;
	const remembered = untrack(
		() => section.openOnEntry || sectionOpen(preferences, section.id, section.defaultOpen ?? true),
	);
	// A click wins; until then an empty section stays closed and a filled one follows what was remembered.
	let chosen = $state<boolean | null>(null);
	const open = $derived(chosen ?? (section.empty ? false : remembered));
	const contentId = $derived(`section-${section.id}`);

	function toggle() {
		chosen = !open;
		if (!section.empty) rememberSection(preferences, section.id, chosen);
	}

	async function add() {
		chosen = true;
		await tick();
		section.add?.onadd();
	}
</script>

<section
	aria-label={section.icon ? section.title : undefined}
	data-section={section.id}
	data-detail-card={section.icon ? '' : undefined}
	class="reveal-scope border-b"
	data-open={open ? '' : undefined}
>
	<div data-section-heading class="flex flex-wrap items-center gap-1">
		<svelte:element this={section.icon ? 'h2' : 'div'} class={section.icon ? 'flex min-w-0 flex-auto' : 'contents'}>
			<button
				type="button"
				class="hover:text-foreground flex min-h-12 min-w-0 flex-auto items-center gap-2 rounded-md px-1 text-left text-[13px] font-semibold"
				aria-expanded={open}
				aria-controls={contentId}
				onclick={toggle}
			>
				{#if section.icon}{@const Icon = section.icon}<Icon class="size-4 shrink-0" />{/if}
				<ChevronDown
					class="text-muted-foreground size-4 shrink-0 {section.icon
						? 'order-last'
						: ''} transition-transform duration-300 ease-[var(--ease-out)] {open ? '' : '-rotate-90'}"
				/>
				<span class="flex min-w-0 flex-wrap items-baseline wrap-anywhere [column-gap:inherit]">
					<span class="max-md:hyphens-auto max-md:text-balance">{section.title}</span>
					{#if section.count !== undefined && section.count !== ''}
						<span
							class="text-muted-foreground font-normal tabular-nums {typeof section.count === 'string'
								? 'text-balance max-md:text-sm'
								: ''}"
						>
							{section.count}
						</span>
					{/if}
				</span>
			</button>
		</svelte:element>
		{#if tools}<span class="reveal ms-auto flex max-w-full flex-wrap items-center gap-1 max-md:[&>.toggletip]:size-11">
				{@render tools()}
			</span>{/if}
		{#if section.add}<button
				type="button"
				class="text-muted-foreground hover:bg-accent hover:text-foreground touch-target grid size-8 shrink-0 place-items-center rounded-md {tools
					? ''
					: 'ms-auto'}"
				aria-label={section.add.label}
				onclick={add}
			>
				<Plus class="size-4" />
			</button>{/if}
	</div>
	<div
		id={contentId}
		class="grid transition-[grid-template-rows] duration-300 ease-[var(--ease-out)] {open
			? 'grid-rows-[1fr]'
			: 'grid-rows-[0fr]'}"
		inert={!open}
	>
		<!-- Clips for the open/close animation, but 4px wider than the content, so focus rings stay whole. -->
		<div class="-mx-1 -mt-1 overflow-hidden px-1 pt-1">
			<div
				data-section-body
				class="pb-3 transition-[opacity,transform] duration-300 ease-[var(--ease-out)] {open
					? 'translate-y-0 opacity-100 delay-75'
					: '-translate-y-1 opacity-0'}"
			>
				{@render children()}
			</div>
		</div>
	</div>
</section>

<style>
	section[data-detail-card] {
		border: 1px solid var(--border);
		background: var(--card);
		border-radius: var(--detail-radius);
		min-width: 0;
	}
	section[data-detail-card] > [data-section-heading] {
		padding: 0.25rem var(--detail-gap);
	}
	section[data-detail-card][data-open] > [data-section-heading] {
		border-bottom: 1px solid var(--border);
	}
	section[data-detail-card] > [data-section-heading] button[aria-expanded] {
		min-height: 2.2rem;
		font-size: var(--detail-title);
		letter-spacing: -0.01em;
	}
	section[data-detail-card] > div[id] {
		padding-inline: 0.85rem;
	}
	section[data-detail-card] [data-section-body] {
		padding-block: 0.5rem;
	}

	@media (width < 48rem) {
		section[data-detail-card] {
			box-shadow: var(--shadow-sm);
		}
		section[data-detail-card] > [data-section-heading] {
			container: card-heading / inline-size;
			padding: 0.25rem var(--detail-gap);
		}
		section[data-detail-card] > [data-section-heading] button[aria-expanded] {
			padding-inline: 0;
			min-height: 2.875rem;
			gap: 0.625rem;
		}
		section[data-detail-card] > [data-section-heading] :global(svg) {
			width: 1.25rem;
			height: 1.25rem;
		}
		@container card-heading (width < 13rem) {
			section[data-detail-card] > [data-section-heading] button[aria-expanded] {
				gap: 0.375rem;
				font-size: 0.9375rem;
			}
			section[data-detail-card] > [data-section-heading] :global(svg) {
				width: 1rem;
				height: 1rem;
			}
		}
		section[data-detail-card] > [data-section-heading] :global(.order-last) {
			margin-inline-start: auto;
		}
		section[data-detail-card] > div[id] {
			padding-inline: var(--detail-gap);
		}
		section[data-detail-card] [data-section-body] {
			padding-block: 0.75rem;
		}
		section[data-detail-card] [data-section-body]:has(> :global([data-attributes]):first-child) {
			padding-block-start: 0;
		}
	}
</style>
