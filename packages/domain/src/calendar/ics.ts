export type IcsAppointment = {
	id: string;
	startsAt: string;
	endsAt: string;
	title: string;
	location?: string;
	description?: string;
	sequence: number;
	tentative?: boolean;
};
const encoder = new TextEncoder();
function stamp(instant: string) {
	return new Date(instant)
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');
}
function escapeText(text: string) {
	return text
		.replace(/\\/g, '\\\\')
		.replace(/\r\n|\r|\n/g, '\\n')
		.replace(/[,;]/g, '\\$&');
}
function fold(line: string): string {
	let result = '',
		octets = 0;
	for (const character of line) {
		const size = encoder.encode(character).length;
		if (octets + size > 75) {
			result += '\r\n ';
			octets = 1;
		}
		result += character;
		octets += size;
	}
	return result;
}
export function buildAppointmentIcs(
	events: readonly IcsAppointment[],
	method: 'REQUEST' | 'CANCEL',
	now: string,
	organizer?: string,
	attendee?: string,
): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//CLinks//Appointments//DE',
		'CALSCALE:GREGORIAN',
		'METHOD:' + method,
	];
	for (const event of events) {
		lines.push(
			'BEGIN:VEVENT',
			'UID:' + escapeText(event.id) + '@clinks.ch',
			'DTSTAMP:' + stamp(now),
			'DTSTART:' + stamp(event.startsAt),
			'DTEND:' + stamp(event.endsAt),
			'SEQUENCE:' + Math.max(0, Math.trunc(event.sequence)),
			'SUMMARY:' + escapeText(event.title),
			'STATUS:' + (method === 'CANCEL' ? 'CANCELLED' : event.tentative ? 'TENTATIVE' : 'CONFIRMED'),
		);
		if (organizer) lines.push('ORGANIZER:mailto:' + encodeURI(organizer));
		if (attendee) lines.push('ATTENDEE:mailto:' + encodeURI(attendee));
		if (event.location) lines.push('LOCATION:' + escapeText(event.location));
		if (event.description) lines.push('DESCRIPTION:' + escapeText(event.description));
		lines.push('END:VEVENT');
	}
	return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
