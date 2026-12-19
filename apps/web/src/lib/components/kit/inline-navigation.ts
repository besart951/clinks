// A field group keeps normal Tab behaviour between its parts.
function advance(event: KeyboardEvent) {
	if (event.key !== 'Tab' || event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
	const target = event.target;
	if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
	const row = target.closest('[data-editing]');
	if (!row) return;
	const inputs = row.querySelectorAll('input,select');
	if (target !== inputs[event.shiftKey ? 0 : inputs.length - 1]) return;
	const root = event.currentTarget as HTMLElement;
	const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-inline-field]'));
	if (!rows.includes(row as HTMLElement)) return;
	const step = event.shiftKey ? -1 : 1;
	for (let i = rows.indexOf(row as HTMLElement) + step; i >= 0 && i < rows.length; i += step) {
		const next = rows[i]?.querySelector<HTMLElement>('[data-inline-start],input,select');
		if (!next || next.closest('[inert],:disabled') || !next.getClientRects().length) continue;
		event.preventDefault();
		if (next.hasAttribute('data-inline-start')) next.click();
		else next.focus();
		return;
	}
}
export function inlineNavigation(node: HTMLElement) {
	// Keep the previous input focused until click. Saving on mousedown can reflow
	// a long value between press and release and swallow the intended click.
	function keepTarget(event: MouseEvent) {
		if (event.button !== 0 || !(event.target instanceof Element)) return;
		if (event.target.closest('[data-inline-start]') && document.activeElement?.closest('[data-editing]'))
			event.preventDefault();
	}
	node.addEventListener('mousedown', keepTarget);
	node.addEventListener('keydown', advance);
	return () => {
		node.removeEventListener('mousedown', keepTarget);
		node.removeEventListener('keydown', advance);
	};
}
