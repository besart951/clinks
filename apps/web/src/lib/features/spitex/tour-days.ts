import type { CalendarDate } from '@clinks/domain/records';
import type { Translator } from '#lib/i18n/translator.svelte';

/** A day in the tour plan as short as it can be read: «Mo 23». */
export function tourDayName(i18n: Pick<Translator, 'format'>, day: CalendarDate) {
	return `${i18n.format(day, { weekday: 'short' }).replace(/\.$/u, '')} ${Number(day.slice(8))}`;
}
