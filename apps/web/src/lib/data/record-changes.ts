// Workspace records contain serialisable fields. In particular, read-back
// arrays are new instances even if their contents have not changed.
function sameValue(a: unknown, b: unknown) {
	return Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);
}

/** Send only the fields the editor actually changed. */
export function changes<Row extends object>(current: Row, next: Partial<Row>): Partial<Row> | null {
	const changed = Object.entries(next).filter(([field, value]) => !sameValue(value, current[field as keyof Row]));
	return changed.length ? (Object.fromEntries(changed) as Partial<Row>) : null;
}

/** A later edit to an owned field prevents the complete undo. Changes by another
 * editor to unrelated fields survive, even when the original form sent them too. */
export function inversePatch<Row extends object, Field extends keyof Row>(
	original: Row,
	saved: Row,
	current: Row,
	patch: Partial<Pick<Row, Field>>,
): Partial<Pick<Row, Field>> | null {
	const previous: Partial<Pick<Row, Field>> = {};
	for (const key of Object.keys(patch) as Field[]) {
		if (sameValue(original[key], saved[key])) continue;
		if (!sameValue(current[key], saved[key])) return null;
		previous[key] = original[key];
	}
	return previous;
}
