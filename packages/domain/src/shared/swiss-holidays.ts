export const swissCantons = [
	'AG',
	'AI',
	'AR',
	'BE',
	'BL',
	'BS',
	'FR',
	'GE',
	'GL',
	'GR',
	'JU',
	'LU',
	'NE',
	'NW',
	'OW',
	'SG',
	'SH',
	'SO',
	'SZ',
	'TG',
	'TI',
	'UR',
	'VD',
	'VS',
	'ZG',
	'ZH',
] as const;
export type SwissCanton = (typeof swissCantons)[number];

export function shiftDate(date: string, days: number): string {
	return new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
}
function easterSunday(year: number): string {
	// Gregorian computus; terms follow the Meeus/Jones/Butcher algorithm.
	const a = year % 19,
		b = Math.floor(year / 100),
		c = year % 100,
		d = Math.floor(b / 4),
		e = b % 4;
	const f = Math.floor((b + 8) / 25),
		g = Math.floor((b - f + 1) / 3),
		h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4),
		k = c % 4,
		l = (32 + 2 * e + 2 * i - h - k) % 7,
		m = Math.floor((a + 11 * h + 22 * l) / 451);
	const ordinal = h + l - 7 * m + 114;
	return new Date(Date.UTC(year, Math.floor(ordinal / 31) - 1, (ordinal % 31) + 1)).toISOString().slice(0, 10);
}

/** SECO Feiertage Schweiz (2024), supplemented by cantonal public rest days in Ticino.
 * Only canton-wide full days are imported; local closures and half-days belong in practice overrides. */
export function swissPublicHolidays(canton: SwissCanton, year: number): { date: string; label: string }[] {
	const holidays: { date: string; label: string }[] = [];
	const easter = easterSunday(year);
	const fixed = (day: string) => year + '-' + day;
	const weekday = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();
	const add = (date: string, label: string, regions?: string) => {
		if (!regions || regions.split(' ').includes(canton)) holidays.push({ date, label });
	};
	add(fixed('01-01'), 'Neujahr');
	add(fixed('01-02'), 'Berchtoldstag', 'BE TG VD');
	if (canton === 'NE' && weekday(fixed('01-02')) === 1) add(fixed('01-02'), 'Berchtoldstag');
	add(fixed('01-06'), 'Dreikönigstag', 'TI');
	add(fixed('03-01'), 'Tag der Republik', 'NE');
	add(fixed('03-19'), 'Josefstag', 'SZ TI VS');
	const firstThursday = shiftDate(fixed('04-01'), (4 - weekday(fixed('04-01')) + 7) % 7);
	add(firstThursday === shiftDate(easter, -3) ? shiftDate(firstThursday, 7) : firstThursday, 'Näfelser Fahrt', 'GL');
	if (canton !== 'TI' && canton !== 'VS') add(shiftDate(easter, -2), 'Karfreitag');
	add(shiftDate(easter, 1), 'Ostermontag', 'AI AR BE BL BS GE GL GR JU LU SG SH TG TI VD ZH');
	add(fixed('05-01'), 'Tag der Arbeit', 'BL BS JU NE SH TI ZH');
	add(shiftDate(easter, 39), 'Auffahrt');
	add(shiftDate(easter, 50), 'Pfingstmontag', 'AI AR BE BL BS GE GR JU LU SG SH TG TI VD ZH');
	add(shiftDate(easter, 60), 'Fronleichnam', 'AI JU LU NW OW SZ TI UR VS ZG');
	add(fixed('06-23'), 'Unabhängigkeitstag', 'JU');
	add(fixed('06-29'), 'Peter und Paul', 'TI');
	add(fixed('08-01'), 'Bundesfeiertag');
	add(fixed('08-15'), 'Mariä Himmelfahrt', 'LU NW OW SZ TI UR VS ZG');
	const firstSunday = shiftDate(fixed('09-01'), (7 - weekday(fixed('09-01'))) % 7);
	add(shiftDate(firstSunday, 4), 'Genfer Bettag', 'GE');
	add(shiftDate(firstSunday, 15), 'Bettagsmontag', 'VD');
	add(fixed('11-01'), 'Allerheiligen', 'GL LU NW OW SG SZ TI UR VS ZG');
	add(fixed('12-08'), 'Mariä Empfängnis', 'LU NW OW SZ TI UR VS ZG');
	add(fixed('12-25'), 'Weihnachten');
	add(fixed('12-26'), 'Stephanstag', 'BE BL BS GL GR LU SG SH TG TI ZH');
	if (
		(canton === 'NE' && weekday(fixed('12-26')) === 1) ||
		(['AI', 'AR'].includes(canton) && ![1, 5].includes(weekday(fixed('12-25'))))
	)
		add(fixed('12-26'), 'Stephanstag');
	add(fixed('12-31'), 'Wiederherstellung der Republik', 'GE');
	return holidays.sort((a, b) => a.date.localeCompare(b.date));
}
