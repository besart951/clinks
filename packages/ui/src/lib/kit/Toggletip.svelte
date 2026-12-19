<!--
	An «i» button that reveals an explanation most people do not need every time: why a field is required, how a
	feature works, what a setting means. Click, tap or Enter opens it; where the browser supports interest invokers,
	hover and focus open it as well. Escape and a click elsewhere close it.

	With `trigger`, the button shows that content instead of the «i» (an avatar, a shortened note, a code): the peek
	at a name or the full text is then reachable on touch and by keyboard too, not only by hovering.
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { on } from 'svelte/events';
	import Info from '@lucide/svelte/icons/info';

	let {
		label,
		trigger,
		children,
	}: {
		/** What the button reveals, e.g. «Mehr zu Mahnwesen»: the «i» alone is no name. */
		label: string;
		/** Visible content of the button in place of the «i». */
		trigger?: Snippet;
		children: Snippet;
	} = $props();

	const id = $props.id();
	let open = $state(false);

	// Where `popover="hint"` is unknown it falls back to `manual`, which a click would never close. Switch to
	// `auto` before it opens (the browser reads the type after `beforetoggle`).
	const hintSupported = (() => {
		if (typeof document === 'undefined') return true;
		const probe = document.createElement('div');
		probe.popover = 'hint';
		return probe.popover === 'hint';
	})();

	let anchor: HTMLButtonElement;
	let panel: HTMLDivElement;
	let removeEscape: (() => void) | undefined;
	let dismissed = false;

	function beforeToggle(event: ToggleEvent) {
		removeEscape?.();
		removeEscape = undefined;
		if (event.newState !== 'open') return;
		if (!hintSupported) panel.popover = 'auto';
		// The browser dispatches toggle later. A fast Escape must reach us before the parent dialog.
		removeEscape = on(window, 'keydown', closeHint, { capture: true });
	}

	function allowInterest() {
		dismissed = false;
	}

	onMount(() => {
		// A delayed hover scheduled before Escape must not open the same hint a second time.
		const stop = on(panel, 'interest', (event) => {
			if (dismissed) event.preventDefault();
		});
		return () => {
			removeEscape?.();
			stop();
		};
	});

	// Close the help first. Escape must not also dismiss a parent sheet or dialog.
	function closeHint(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !panel.matches(':popover-open'))
			return;
		event.preventDefault();
		event.stopPropagation();
		dismissed = true;
		panel.hidePopover();
	}

	$effect(() => {
		if (!open) return;
		// Scrolling a table or changing the zoom can move the trigger out of view.
		const observer = new IntersectionObserver(([entry]) => {
			if (entry && !entry.isIntersecting && panel?.matches(':popover-open')) panel.hidePopover();
		});
		observer.observe(anchor);
		return () => observer.disconnect();
	});

	// `interestfor` is not in Svelte's element types yet; it opens the hint on hover, focus and long-press.
	const interest = { interestfor: id };
</script>

<button
	bind:this={anchor}
	type="button"
	class="toggletip focus-visible:ring-ring/50 inline-flex shrink-0 items-center rounded-full align-middle outline-none focus-visible:ring-3 {trigger
		? 'max-w-full min-w-0 cursor-help'
		: 'text-muted-foreground hover:text-foreground size-6 justify-center'}"
	popovertarget={id}
	popovertargetaction="show"
	aria-label={label}
	aria-expanded={open}
	{...interest}
	onpointerenter={allowInterest}
	onfocus={allowInterest}
	onclick={(event) => event.stopPropagation()}
>
	{#if trigger}{@render trigger()}{:else}<Info class="size-4" aria-hidden="true" />{/if}
</button>
<div
	bind:this={panel}
	{id}
	popover="hint"
	role="tooltip"
	class="toggletip-panel bg-popover text-popover-foreground max-w-[min(20rem,calc(100vw-2rem))] rounded-lg border p-3 text-left text-sm leading-relaxed font-normal wrap-anywhere whitespace-normal shadow-md"
	onbeforetoggle={beforeToggle}
	ontoggle={(event) => (open = event.newState === 'open')}
>
	{@render children()}
</div>

<style>
	/* Next to its button where anchor positioning exists; elsewhere a sheet along the bottom edge. */
	@supports (position-area: block-end span-all) and (justify-self: anchor-center) {
		.toggletip-panel {
			inset: auto;
			margin: 0.25rem;
			/* The whole row is available, including when the button sits against the right edge. */
			position-area: block-end span-all;
			justify-self: anchor-center;
			position-try-fallbacks: flip-block;
		}
	}

	@supports not ((position-area: block-end span-all) and (justify-self: anchor-center)) {
		.toggletip-panel {
			position: fixed;
			inset: auto 0.5rem 0.5rem 0.5rem;
			width: auto;
			max-width: none;
			margin: 0;
		}
	}

	.toggletip {
		--interest-delay-start: 0.3s;
		interest-delay-start: var(--interest-delay-start);
	}
</style>
