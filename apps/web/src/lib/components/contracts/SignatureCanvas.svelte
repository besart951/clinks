<script lang="ts">
	import { contractText, type ContractText } from '#lib/components/contracts/translate';
	import { Button } from '@clinks/ui/components/ui/button';

	type Point = { x: number; y: number };
	let { t, strokes = $bindable() }: { t?: ContractText; strokes: Point[][] } = $props();
	const translate = contractText(() => t);
	let canvas: HTMLCanvasElement;
	let pending = $state<Point[]>([]);
	let pointer: number | null = null;
	let sampledAt = 0;
	const count = $derived(strokes.reduce((sum, s) => sum + s.length, 0));
	function repaint(el: HTMLCanvasElement, all: Point[][]) {
		const ctx = el.getContext('2d');
		if (!ctx) return;
		ctx.clearRect(0, 0, el.width, el.height);
		ctx.strokeStyle = '#18242c';
		ctx.lineWidth = 3;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		for (const line of all) {
			if (!line.length) continue;
			ctx.beginPath();
			ctx.moveTo(line[0].x * el.width, line[0].y * el.height);
			for (let i = 1; i < line.length; i++) {
				const prev = line[i - 1],
					p = line[i];
				ctx.quadraticCurveTo(
					prev.x * el.width,
					prev.y * el.height,
					((prev.x + p.x) * el.width) / 2,
					((prev.y + p.y) * el.height) / 2,
				);
			}
			const last = line.at(-1)!;
			ctx.lineTo(last.x * el.width, last.y * el.height);
			ctx.stroke();
		}
	}
	$effect(() => {
		if (canvas) repaint(canvas, [...strokes, pending]);
	});
	function sample(e: PointerEvent & { currentTarget: HTMLCanvasElement }) {
		if (pointer !== e.pointerId) return;
		const b = e.currentTarget.getBoundingClientRect(),
			clamp = (n: number) => Math.max(0, Math.min(1, n));
		const events = e.getCoalescedEvents?.() ?? [];
		for (const event of events.length ? events : [e]) {
			if (count + pending.length >= 4000) break;
			const p = { x: clamp((event.clientX - b.left) / b.width), y: clamp((event.clientY - b.top) / b.height) },
				last = pending.at(-1);
			// Retain fine pen details while thinning fast sweeps across the pad.
			const distance = last ? Math.hypot((last.x - p.x) * b.width, (last.y - p.y) * b.height) : Infinity;
			const speed = distance / Math.max(1, event.timeStamp - sampledAt);
			const pressure = event.pointerType === 'pen' ? clamp(event.pressure) : 0.5;
			const spacing = (0.45 + Math.min(speed, 2.5) * 0.45) * (1.25 - 0.5 * pressure);
			if (distance >= spacing) {
				pending.push(p);
				sampledAt = event.timeStamp;
			}
		}
	}
	function start(e: PointerEvent & { currentTarget: HTMLCanvasElement }) {
		if (pointer !== null || !e.isPrimary || e.button !== 0 || strokes.length >= 96) return;
		pointer = e.pointerId;
		e.currentTarget.setPointerCapture(pointer);
		pending = [];
		sample(e);
	}
	function end(e: PointerEvent & { currentTarget: HTMLCanvasElement }) {
		if (pointer !== e.pointerId) return;
		sample(e);
		if (pending.length > 1) strokes = [...strokes, $state.snapshot(pending)];
		pointer = null;
		pending = [];
	}
	function cancel(e: PointerEvent) {
		if (pointer !== e.pointerId) return;
		pointer = null;
		pending = [];
	}
</script>

<canvas
	bind:this={canvas}
	width="960"
	height="320"
	aria-label={translate('ui.ws.contract.field_signature')}
	class="block aspect-[3/1] h-auto w-full touch-none rounded-md border bg-white"
	onpointerdown={start}
	onpointermove={sample}
	onpointerup={end}
	onpointercancel={cancel}
	onlostpointercapture={cancel}
></canvas>
<div class="signature-tools mt-2 flex flex-wrap gap-2">
	<Button
		type="button"
		variant="outline"
		class="min-h-11"
		disabled={!strokes.length}
		onclick={() => (strokes = strokes.slice(0, -1))}
	>
		{translate('ui.ws.contract.undo')}
	</Button><Button
		type="button"
		variant="ghost"
		class="min-h-11"
		disabled={!strokes.length}
		onclick={() => (strokes = [])}
	>
		{translate('ui.ws.contract.clear')}
	</Button>
</div>
