import type { AppointmentKind, PhysioService, SpitexService } from '@clinks/domain/appointments';

type SuggestionKey = `ui.ws.calendar.suggest.${string}`;

/** What is usually done in a Spitex visit of each service: one click puts it into the activity. */
const spitex = {
	treatment_care: ['medication', 'dressing', 'blood_pressure'],
	basic_care: ['morning_care', 'compression', 'mobilisation'],
	assessment: ['needs_assessment', 'first_visit'],
	housekeeping: ['shopping', 'cleaning', 'laundry'],
	support: ['doctor_visit', 'walk'],
} as const satisfies Record<SpitexService, readonly string[]>;

const physio = {
	general: ['treatment', 'progress_check'],
	complex: ['treatment', 'progress_check'],
	home: ['treatment', 'progress_check'],
	initial: ['findings'],
} as const satisfies Record<PhysioService, readonly string[]>;

const byKind = {
	meeting: ['team_meeting', 'case_review', 'roster'],
	physio: ['treatment', 'progress_check', 'findings'],
	spitex: ['medication', 'morning_care', 'shopping'],
	other: [],
} as const satisfies Record<AppointmentKind, readonly string[]>;

/** The catalog keys of the activities offered for a kind of appointment and, where chosen, its service. */
export function titleSuggestions(
	kind: AppointmentKind,
	service: PhysioService | SpitexService | null,
): SuggestionKey[] {
	const names: readonly string[] =
		kind === 'spitex' && service && service in spitex
			? spitex[service as SpitexService]
			: kind === 'physio' && service && service in physio
				? physio[service as PhysioService]
				: byKind[kind];
	return names.map((name) => `ui.ws.calendar.suggest.${name}` as const);
}

/** Adds a suggested activity to the title: it becomes the title, or is appended once. */
export function withSuggestion(title: string, text: string): string {
	const current = title.trim();
	if (!current) return text;
	return current.toLowerCase().includes(text.toLowerCase()) ? current : `${current}, ${text}`;
}
