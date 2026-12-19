import type { PositionedAppointment } from '@clinks/domain/layout';

type Slot = Pick<PositionedAppointment, 'top' | 'height' | 'lanes'>;

/** layoutDay is sorted by start. A chain is continuous until the last occupied minute. */
export function weekGroups<T extends Slot>(items: T[], width: number) {
	const groups: { items: T[]; end: number }[] = [];
	for (const item of items) {
		const previous = groups.at(-1);
		const end = item.top + item.height;
		if (
			previous &&
			item.top < previous.end &&
			item.lanes > 1 &&
			previous.items[0]!.lanes > 1 &&
			width > 0 &&
			width / item.lanes < 64
		) {
			previous.items.push(item);
			previous.end = Math.max(previous.end, end);
		} else groups.push({ items: [item], end });
	}
	return groups;
}
