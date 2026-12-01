<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';

	type Point = { x: number; y: number };
	let {
		strokes = $bindable(),
		disabled = false,
		limit = $bindable(false),
	}: { strokes: Point[][]; limit?: boolean; disabled?: boolean } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let drawing = $state<Point[]>([]);
	let pointer: number | null = null;

	const pointCount = $derived(strokes.reduce((total, line) => total + line.length, 0));

	function point(event: PointerEvent, surface: HTMLElement): Point {
		const rect = surface.getBoundingClientRect();
		const clamp = (value: number) => Math.min(1, Math.max(0, value));
		return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
	}
	function start(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (disabled || limit || pointer !== null || !event.isPrimary || event.button !== 0) return;
		if (strokes.length >= 96 || pointCount >= 3999) {
			limit = true;
			return;
		}
		event.currentTarget.setPointerCapture(event.pointerId);
		pointer = event.pointerId;
		drawing = [point(event, event.currentTarget)];
	}
	function move(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (pointer !== event.pointerId) return;
		const next = point(event, event.currentTarget);
		const last = drawing[drawing.length - 1];
		if (!last || Math.hypot((next.x - last.x) * 3, next.y - last.y) < 0.006) return;
		if (pointCount + drawing.length >= 4000) {
			limit = true;
			return;
		}
		drawing.push(next);
	}
	function finish(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (pointer !== event.pointerId) return;
		move(event);
		if (!limit && drawing.length >= 2) strokes = [...strokes, drawing];
		cancel(event);
	}
	function cancel(event: PointerEvent) {
		if (pointer !== event.pointerId) return;
		pointer = null;
		drawing = [];
	}
	function clear() {
		pointer = null;
		drawing = [];
		limit = false;
		strokes = [];
	}
</script>

<fieldset class="min-w-0 space-y-2" {disabled}>
	<legend class="text-sm font-medium">{workspace.t('ui.ws.physio_contract.signature')}</legend>
	<p class="text-muted-foreground text-sm" id={uid}>{workspace.t('ui.ws.physio_contract.draw_hint')}</p>
	<div
		class="relative aspect-[3/1] w-full touch-none overflow-hidden rounded-md border bg-white text-black select-none"
		role="img"
		aria-label={workspace.t('ui.ws.physio_contract.signature')}
		aria-describedby={uid}
		onpointerdown={start}
		onpointermove={move}
		onpointerup={finish}
		onpointercancel={cancel}
		onlostpointercapture={cancel}
	>
		<svg
			viewBox="0 0 900 300"
			preserveAspectRatio="none"
			aria-hidden="true"
			class="pointer-events-none absolute inset-0 h-full w-full"
		>
			<line x1="24" x2="876" y1="235" y2="235" stroke="#c5c5c5" stroke-width="1" />
			{#each [...strokes, drawing] as line, index (index)}
				<polyline
					points={line.map((p) => [p.x * 900, p.y * 300].join(',')).join(' ')}
					fill="none"
					stroke="currentColor"
					stroke-width="2.8"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			{/each}
		</svg>
	</div>
	{#if limit}<p role="alert" class="text-destructive text-sm">{workspace.t('ui.ws.physio_contract.draw_limit')}</p>{/if}
	<Button type="button" variant="outline" size="sm" disabled={!strokes.length && !limit} onclick={clear}>
		{workspace.t('ui.ws.physio_contract.clear')}
	</Button>
</fieldset>
