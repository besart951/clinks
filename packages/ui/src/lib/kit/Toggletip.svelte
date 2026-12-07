<!--
	An «i» button that reveals an explanation most people do not need every time: why a field is required, how a
	feature works, what a setting means. Click, tap or Enter opens it; where the browser supports interest invokers,
	hover and focus open it as well. Escape and a click elsewhere close it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Info from '@lucide/svelte/icons/info';

	let {
		label,
		children,
	}: {
		/** What the button reveals, e.g. «Mehr zu Mahnwesen»: the «i» alone is no name. */
		label: string;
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

	function beforeToggle(event: ToggleEvent) {
		if (event.newState === 'open' && !hintSupported) (event.currentTarget as HTMLElement).popover = 'auto';
	}

	// `interestfor` is not in Svelte's element types yet; it opens the hint on hover, focus and long-press.
	const interest = { interestfor: id };
</script>

<button
	type="button"
	class="toggletip text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle outline-none focus-visible:ring-3"
	popovertarget={id}
	popovertargetaction="show"
	aria-label={label}
	aria-expanded={open}
	{...interest}
>
	<Info class="size-4" aria-hidden="true" />
</button>
<div
	{id}
	popover="hint"
	role="tooltip"
	class="toggletip-panel bg-popover text-popover-foreground max-w-[min(20rem,calc(100vw-2rem))] rounded-lg border p-3 text-left text-sm leading-relaxed font-normal shadow-md"
	onbeforetoggle={beforeToggle}
	ontoggle={(event) => (open = event.newState === 'open')}
>
	{@render children()}
</div>

<style>
	/* Next to its button where anchor positioning exists; elsewhere a sheet along the bottom edge. */
	@supports (position-area: block-end) {
		.toggletip-panel {
			inset: auto;
			margin: 0.25rem;
			position-area: block-end span-inline-end;
			position-try-fallbacks:
				flip-block,
				flip-inline,
				flip-block flip-inline;
		}
	}

	@supports not (position-area: block-end) {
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
