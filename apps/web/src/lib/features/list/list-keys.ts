import type { KeyHelp } from '../../state/page-keys.ts';
import type { ListAction } from './list-actions.ts';
/** How keys are printed: «Entf», «F2», «S». */
const keyNames: Partial<Record<string, string>> = {
	Delete: 'ui.ws.keys.delete',
	Backspace: 'ui.ws.keys.backspace',
	Enter: 'ui.ws.keys.enter',
	' ': 'ui.ws.keys.space',
	Escape: 'ui.ws.keys.escape',
};

export function printKey(key: string, t: (key: string) => string): string {
	const name = keyNames[key];
	return name ? t(name) : key.length === 1 ? key.toUpperCase() : key;
}

export function listHelp<T>(t: (key: string) => string, sample: T[], actions: ListAction<T>[]): KeyHelp[] {
	return [
		{ keys: ['↑', '↓'], label: t('ui.ws.keys.move') },
		{ keys: ['Shift', '↑', '↓'], label: t('ui.ws.keys.extend') },
		{ keys: [printKey('Enter', t)], label: t('ui.ws.keys.open') },
		{ keys: ['Ctrl', 'A'], label: t('ui.ws.select_all') },
		{ keys: [printKey('Escape', t)], label: t('ui.ws.list.clear_selection') },
		...actions
			.filter((action) => action.key)
			.map((action) => ({ keys: [printKey(action.key!, t)], label: action.label(sample) })),
	];
}

/** An initial Up enters at the last row. Down starts at the first. */
export function nextRowIndex<Id>(order: Id[], anchor: Id | null, step: number) {
	const from = anchor === null ? -1 : order.indexOf(anchor);
	return Math.min(order.length - 1, Math.max(0, from === -1 ? (step > 0 ? 0 : order.length - 1) : from + step));
}
