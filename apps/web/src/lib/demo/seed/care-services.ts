import type { PhysioService, SpitexService } from '@clinks/domain/appointments';
import { type SeedContext, pick } from './context.ts';

export type CareIndustry = 'physio' | 'spitex';

export const physioServicesByWeight: PhysioService[] = ['general', 'general', 'general', 'complex', 'home', 'initial'];
const spitexServicesByWeight: SpitexService[] = [
	'basic_care',
	'basic_care',
	'treatment_care',
	'treatment_care',
	'housekeeping',
	'assessment',
	'support',
];
export const spitexDurations: { [service in SpitexService]: number } = {
	assessment: 60,
	treatment_care: 30,
	basic_care: 45,
	housekeeping: 90,
	support: 60,
};

/** What a demo visit or treatment is about, as the activity suggestions of the appointment sheet name it. */
const demoActivities: Record<SpitexService | PhysioService, readonly string[]> = {
	treatment_care: ['Medikamente richten', 'Verbandswechsel', 'Blutdruck messen'],
	basic_care: ['Morgenpflege', 'Kompressionsstrümpfe anziehen', 'Mobilisation'],
	assessment: ['Bedarfsabklärung', 'Erstgespräch'],
	housekeeping: ['Wocheneinkauf', 'Wohnungsreinigung', 'Wäsche'],
	support: ['Arztbegleitung', 'Spaziergang'],
	general: ['Behandlung', 'Verlaufskontrolle'],
	complex: ['Behandlung', 'Verlaufskontrolle'],
	home: ['Behandlung', 'Verlaufskontrolle'],
	initial: ['Befundaufnahme'],
};

// Chosen by position, not at random, so the rest of the demo data stays the same.
export function demoActivity(service: SpitexService | PhysioService, index: number): string {
	const activities = demoActivities[service];
	return activities[index % activities.length]!;
}

export function pickService(context: SeedContext, industry: CareIndustry) {
	if (industry === 'physio') {
		const service = pick(context, physioServicesByWeight);
		return { service, duration: service === 'initial' ? 45 : 30 };
	}
	const service = pick(context, spitexServicesByWeight);
	return { service, duration: spitexDurations[service] };
}
