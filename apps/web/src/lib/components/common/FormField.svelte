<!--
	A label, its control and what to know about it. `format` stands above the control (an autocomplete list would
	cover it below), the error below. The browser's own checks (`required`, `type="email"`, `pattern` …) show only
	after the person interacted with the field, never when a form opens; an error from saving shows at once.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Label } from '@clinks/ui/components/ui/label';
	import { userValidity } from '#lib/platform/user-validity';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { validityMessage } from './validity-message.ts';

	let {
		id,
		label,
		feedback = {},
		children,
		class: className = '',
	}: {
		id: string;
		label: string;
		/** Format above the input, error or hint below. */
		feedback?: { format?: string; error?: string; hint?: string };
		children: Snippet;
		class?: string;
	} = $props();
	const { format, error, hint } = $derived(feedback);

	const workspace = useWorkspace();
	let checked = $state('');
	const shown = $derived(error || checked);
</script>

<div
	class="space-y-1.5 {className}"
	{@attach userValidity({
		id,
		locale: workspace.i18n.locale,
		describe: (control) => validityMessage(control, (key, params) => workspace.t(key, params), format),
		report: (message) => (checked = message),
	})}
>
	<Label for={id}>{label}</Label>
	{#if format}<p id="{id}-format" class="text-muted-foreground text-xs">{format}</p>{/if}
	{@render children()}
	{#if shown}
		<!-- An error from saving is announced here; one from the browser's checks through the page's live region. -->
		<p id="{id}-error" class="text-destructive text-xs" aria-live={error ? 'polite' : undefined}>{shown}</p>
	{:else if hint}
		<p id="{id}-hint" class="text-muted-foreground text-xs">{hint}</p>
	{/if}
</div>
