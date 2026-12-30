import { addDays, addMonths } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add, between } from './context.ts';
import { careDoctors } from './spitex.ts';

const demoMedications = [
	{ name: 'Torasemid 10 mg', form: 'Tablette', doses: ['1', '', '', ''], handling: 'spitex_prepares' },
	{ name: 'Metformin 500 mg', form: 'Tablette', doses: ['1', '', '1', ''], handling: 'spitex_prepares' },
	{ name: 'Pantoprazol 20 mg', form: 'Tablette', doses: ['1', '', '', ''], handling: 'self' },
	{ name: 'Insulin Lantus', form: 'Pen', doses: ['', '', '', '18 E'], handling: 'spitex_prepares' },
	{ name: 'Dafalgan 500 mg', form: 'Tablette', doses: ['', '', '', ''], handling: 'reserve' },
	{ name: 'Quetiapin 25 mg', form: 'Tablette', doses: ['', '', '½', ''], handling: 'spitex_prepares' },
] as const;
const demoGoals = [
	['Bleibt sturzfrei in der Wohnung', 'Rollator bei jedem Gang, Stolperfallen entfernt, Nachtlicht'],
	['Blutdruck im Zielbereich', 'Messen bei jedem Einsatz, Medikamente gerichtet'],
	['Selbständige Körperpflege am Lavabo', 'Anleitung statt Übernahme, Hilfsmittel am Lavabo'],
	['Wunde heilt ohne Infekt', 'Verbandwechsel alle 3 Tage, Fotodokumentation wöchentlich'],
] as const;

/**
 * The care record of the first clients: goals, a medication plan (one stopped), vital signs on their past visits
 * with a few outside the limits, and wounds that heal over their entries.
 */
export function seedCareRecord(context: SeedContext, tenantId: TenantId, clients: Party[], planner: User['id']) {
	const visits = context.snapshot.appointments.filter(
		(row) => row.tenantId === tenantId && row.kind === 'spitex' && row.status === 'done' && row.assigneeId,
	);
	clients.slice(0, 12).forEach((client, index) => {
		for (const [position, [title, measures]] of demoGoals.entries())
			if ((index + position) % 2 === 0)
				add(context, 'careGoals', {
					tenantId,
					partyId: client.id,
					title,
					measures,
					status: (['on_track', 'attention', 'reached'] as const)[(index + position) % 3],
					note: '',
				});
		demoMedications.forEach((medication, position) => {
			if ((index + position) % 3 === 2) return;
			const [doseMorning, doseNoon, doseEvening, doseNight] = medication.doses;
			add(context, 'medications', {
				tenantId,
				partyId: client.id,
				name: medication.name,
				form: medication.form,
				doseMorning,
				doseNoon,
				doseEvening,
				doseNight,
				asNeeded: medication.handling === 'reserve' ? 'bei Schmerzen, max. 4× täglich' : '',
				handling: medication.handling,
				prescribedBy: careDoctors[index % careDoctors.length],
				validFrom: addMonths(context.today, -4),
				stoppedOn: position === 5 ? addDays(context.today, -10) : null,
			});
		});
		if (index % 2 === 0)
			add(context, 'vitalLimits', {
				tenantId,
				partyId: client.id,
				limits: { systolic: { min: 100, max: 150 }, weightGrams: { min: 52_000 } },
			});
		const own = visits.filter((visit) => visit.partyId === client.id);
		own.forEach((visit, position) => {
			const high = (index + position) % 5 === 0;
			add(context, 'vitalSigns', {
				tenantId,
				partyId: client.id,
				appointmentId: visit.id,
				measuredAt: new Date(new Date(visit.start).getTime() + 10 * 60_000).toISOString(),
				measuredBy: visit.assigneeId!,
				systolic: (high ? 158 : 128) + between(context, 0, 12),
				diastolic: 76 + between(context, 0, 12),
				pulse: 64 + between(context, 0, 18),
				weightGrams: position % 3 === 0 ? 61_000 + between(context, 0, 1200) : null,
				temperatureTenths: null,
				glucoseTenths: index % 4 === 1 ? 62 + between(context, 0, 70) : null,
				spo2: null,
				note: '',
			});
		});
		if (index % 4 === 0) {
			const wound = add(context, 'wounds', {
				tenantId,
				partyId: client.id,
				location: index === 0 ? 'Unterschenkel links, lateral' : 'Ferse rechts',
				kind: index === 0 ? 'Ulcus cruris venosum' : 'Dekubitus Kategorie 2',
				since: addMonths(context.today, -1),
				healedOn: null,
			});
			own.slice(0, 4).forEach((visit, position) =>
				add(context, 'woundEntries', {
					tenantId,
					woundId: wound.id,
					partyId: client.id,
					appointmentId: visit.id,
					recordedAt: new Date(new Date(visit.start).getTime() + 20 * 60_000).toISOString(),
					recordedBy: position === 0 ? planner : visit.assigneeId!,
					lengthMm: 42 - position * 4,
					widthMm: 28 - position * 3,
					condition: [
						'Belegt, leicht exsudierend',
						'Granulation beginnt',
						'Granulation, Rand ruhig',
						'Epithelisierung am Rand',
					][position],
					material: 'Hydrokolloid, Kompression Klasse 2',
					changeEveryDays: 3,
					photoDocumentId: null,
				}),
			);
		}
	});
}
