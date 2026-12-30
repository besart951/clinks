import type { Check } from './result.ts';

export interface Probe {
	group: string;
	run: (checks: Check[]) => Promise<void>;
}

/** A failed client constructor or cleanup must leave the remaining probes available and secrets out of the log. */
export async function runProbes(probes: readonly Probe[]): Promise<Check[]> {
	const checks: Check[] = [];
	for (const probe of probes) {
		try {
			await probe.run(checks);
		} catch {
			checks.push({ group: probe.group, status: 'fail', text: 'Prüfung konnte nicht abgeschlossen werden.' });
		}
	}
	return checks;
}

export async function attempt(
	checks: Check[],
	group: string,
	text: string,
	work: () => Promise<boolean | string>,
	hint: string,
) {
	try {
		const result = await work();
		checks.push(
			result === true
				? { group, status: 'ok', text }
				: { group, status: 'fail', text, hint: typeof result === 'string' ? result : hint },
		);
	} catch {
		// Transport errors can include entire connection strings or replies containing credentials.
		checks.push({ group, status: 'fail', text, hint });
	}
}
