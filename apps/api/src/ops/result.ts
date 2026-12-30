export type Status = 'ok' | 'warn' | 'fail';
export interface Check {
	group: string;
	status: Status;
	text: string;
	/** What to do about it. */
	hint?: string;
}

export type AddCheck = (group: string, ok: boolean | Status, text: string, hint?: string) => void;
const symbol: Record<Status, string> = { ok: '✓', warn: '!', fail: '✗' };

export function report(checks: Check[]): string {
	const lines: string[] = [];
	let group = '';
	for (const check of checks) {
		if (check.group !== group) lines.push('', check.group);
		group = check.group;
		lines.push(`  ${symbol[check.status]} ${check.text}`);
		if (check.hint) lines.push(`      → ${check.hint}`);
	}
	const failed = checks.filter((check) => check.status === 'fail').length;
	const warned = checks.filter((check) => check.status === 'warn').length;
	lines.push(
		'',
		failed
			? `${failed} Punkt(e) müssen behoben werden, ${warned} Hinweis(e).`
			: `Technische Prüfung bestanden. ${warned} Hinweis(e).`,
	);
	lines.push('Die Freigaben für den Pilot und für Zahlungen erfolgen separat.');
	return lines.join('\n');
}
