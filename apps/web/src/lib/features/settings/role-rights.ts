import type { Permission } from '@clinks/domain/modules';
/** One line of the rights: an area with a read and/or a write right. */
export interface RightArea {
	area: string;
	read: Permission | null;
	write: Permission | null;
}

/** How far a role reaches in an area. A right of its own (no read/write pair) is only `none` or `write`. */
export type RightLevel = 'none' | 'read' | 'write';

/** What a section's quick buttons set: nothing, everything to see, everything. */
export type GroupLevel = 'none' | 'read' | 'full';

/** The level a set of permissions gives in an area. */
export function levelIn(permissions: readonly Permission[], area: RightArea): RightLevel {
	if (area.write && permissions.includes(area.write)) return 'write';
	if (area.read && permissions.includes(area.read)) return 'read';
	return 'none';
}

/** The permissions after setting an area to a level; editing includes seeing. */
export function withLevel(permissions: readonly Permission[], area: RightArea, level: RightLevel): Permission[] {
	const rest = permissions.filter((permission) => permission !== area.read && permission !== area.write);
	if (level === 'none') return rest;
	if (level === 'read') return area.read ? [...rest, area.read] : rest;
	return [...rest, ...[area.read, area.write].filter((right) => right !== null)];
}

/** Whether an area is a single right that is on or off (e.g. «Woche freigeben»), not a see/edit pair. */
export function isSwitch(area: RightArea): boolean {
	return !area.read || !area.write;
}

export function rightsOf(areas: readonly RightArea[]): Permission[] {
	return areas.flatMap((area) => [area.read, area.write].filter((right) => right !== null));
}
