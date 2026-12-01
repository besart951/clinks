import type { ContractOverlay } from '@clinks/domain/contracts';
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const rounded = (n: number) => Math.round(n * 10000) / 10000;
export function moveOverlay(box: ContractOverlay, dx: number, dy: number, resize: boolean): ContractOverlay {
	if (resize)
		return {
			...box,
			widthPct: rounded(clamp(box.widthPct + dx, 3, 100 - box.xPct)),
			heightPct: rounded(clamp(box.heightPct + dy, 2, 100 - box.yPct)),
		};
	return {
		...box,
		xPct: rounded(clamp(box.xPct + dx, 0, 100 - box.widthPct)),
		yPct: rounded(clamp(box.yPct + dy, 0, 100 - box.heightPct)),
	};
}
export function newOverlay(pageIndex: number, x: number, y: number) {
	return moveOverlay({ pageIndex, xPct: 0, yPct: 0, widthPct: 28, heightPct: 7 }, x, y, false);
}
