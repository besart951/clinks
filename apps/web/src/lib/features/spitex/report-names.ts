import type { UserId } from '@clinks/domain/ids';

/** Keep namesakes apart in the picker and the spreadsheet, even for a single-person export.
 * Numbers depend on sorted IDs rather than selection order. IDs never go into the file. */
export function reportNames(people: readonly { id: UserId; name: string }[], openLabel: string) {
	const groups = new Map<string, UserId[]>();
	for (const { id, name } of people) {
		const ids = groups.get(name) ?? [];
		ids.push(id);
		groups.set(name, ids);
	}
	const taken = new Set([...groups.keys(), openLabel]);
	const names = new Map<UserId, string>();
	for (const [name, ids] of groups) {
		if (ids.length === 1 && name !== openLabel) {
			names.set(ids[0], name);
			continue;
		}
		let n = 0;
		for (const id of ids.sort()) {
			let label;
			do label = `${name} (${++n})`;
			while (taken.has(label));
			taken.add(label);
			names.set(id, label);
		}
	}
	return names;
}
