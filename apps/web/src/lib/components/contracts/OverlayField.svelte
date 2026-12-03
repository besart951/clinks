<script lang="ts">
	import type { ContractFieldDefinition, ContractOverlay } from '@clinks/domain/contracts';
	import { moveOverlay } from '#lib/features/contracts/overlay';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		field,
		role,
		change,
		select,
	}: { field: ContractFieldDefinition; role: string; change: (b: ContractOverlay) => void; select: () => void } =
		$props();
	const workspace = useWorkspace();
	const box = $derived(field.overlay!);
	let frame: HTMLDivElement;
	let drag: {
		id: number;
		x: number;
		y: number;
		w: number;
		h: number;
		resize: boolean;
		initial: ContractOverlay;
	} | null = null;
	function start(e: PointerEvent & { currentTarget: HTMLButtonElement }, resize: boolean) {
		if (!e.isPrimary || e.button !== 0) return;
		const area = frame.parentElement!.getBoundingClientRect();
		drag = { id: e.pointerId, x: e.clientX, y: e.clientY, w: area.width, h: area.height, resize, initial: { ...box } };
		e.currentTarget.setPointerCapture(e.pointerId);
		select();
	}
	function move(e: PointerEvent) {
		if (!drag || drag.id !== e.pointerId) return;
		change(
			moveOverlay(
				drag.initial,
				(100 * (e.clientX - drag.x)) / drag.w,
				(100 * (e.clientY - drag.y)) / drag.h,
				drag.resize,
			),
		);
	}
	function key(e: KeyboardEvent) {
		const d = { ArrowRight: [0.5, 0], ArrowLeft: [-0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
		if (d) {
			e.preventDefault();
			select();
			change(moveOverlay(box, d[0], d[1], e.shiftKey));
		}
	}
</script>

<div
	bind:this={frame}
	class="absolute flex items-stretch border border-solid border-blue-800 bg-blue-100/90 text-blue-950"
	style:left={box.xPct + '%'}
	style:top={box.yPct + '%'}
	style:width={box.widthPct + '%'}
	style:height={box.heightPct + '%'}
>
	<button
		type="button"
		class="min-w-0 flex-1 cursor-move touch-none truncate text-left text-xs"
		aria-label={field.label + ' · ' + role}
		title={workspace.t('ui.ws.contract.move_hint')}
		onkeydown={key}
		onpointerdown={(e) => start(e, false)}
		onpointermove={move}
		onpointerup={() => (drag = null)}
		onlostpointercapture={() => (drag = null)}
		onclick={select}
	>
		✎ {field.label} · {role}
	</button>
	<button
		type="button"
		class="w-4 cursor-nwse-resize touch-none self-end text-xs"
		aria-label={workspace.t('ui.ws.contract.size') + ' · ' + field.label}
		onpointerdown={(e) => start(e, true)}
		onkeydown={key}
		onpointermove={move}
		onpointerup={() => (drag = null)}
		onlostpointercapture={() => (drag = null)}
	>
		↘
	</button>
</div>
