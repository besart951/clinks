import { contact, duration, type Clause, type Draft } from './clauses.ts';

const secrecy: Clause = [
	'Schweigepflicht und Rückgabe\nSie greifen nur im Rahmen Ihrer Aufgabe auf Daten zu. Sie schützen Zugänge und behandeln persönliche, medizinische und betriebliche Angaben auch nach dem Austritt vertraulich. Gesetzliche Meldepflichten und zulässige Meldungen bleiben vorbehalten. Bei Austritt geben Sie Unterlagen, Geräte und Schlüssel zurück.',
	'Confidentiality and return\nAccess data only for your assigned duties. Protect credentials and keep personal, clinical and business information confidential even after departure. Statutory duties and permitted reports remain unaffected. Return records, devices and keys on leaving.',
];
const work: Clause = [
	'Anstellung\nEintritt, Funktion, Aufgaben, Arbeitsort und Leitung: {{terms.services}}. Pensum und vereinbarte Wochenstunden: {{employee.workload}}. Dienstplanung, Pausen und Zeiterfassung: {{terms.schedule}}. Mehrarbeit ist zu melden und wird nach den anwendbaren Regeln ausgeglichen.',
	'Employment\nStart date, position, duties, workplace and supervisor: {{terms.services}}. Work percentage and agreed weekly hours: {{employee.workload}}. Rosters, breaks and timekeeping: {{terms.schedule}}. Report additional hours for compensation under applicable rules.',
];
const conditions: Clause = [
	'Anstellungsbedingungen\nFerienanspruch, Lohnfortzahlung, Versicherungen und anwendbare Gesamtarbeitsverträge: {{terms.coverage}}. Dauer, Probezeit und Kündigungsregeln: {{terms.termination}}. Wir weisen Abzüge auf der Lohnabrechnung aus und ersetzen notwendige Auslagen. Abwesenheiten melden Sie der Leitung umgehend. Zwingendes Recht und verbindliche Gesamtarbeitsverträge gehen vor.',
	'Employment terms\nVacation entitlement, continued pay, insurance and applicable collective agreements: {{terms.coverage}}. Term, probation and termination provisions: {{terms.termination}}. We itemize payroll deductions and reimburse necessary expenses. Report absences to management promptly. Mandatory law and binding collective agreements prevail.',
];
const hourly: Clause = [
	'Stundenlohn\nBruttostundenlohn in CHF: {{pricing.hourlyRate}}. Zuschläge, Ferienlohn, allfälliger 13. Monatslohn und Auszahlungstermin: {{terms.payment}}. Wir rechnen erfasste Arbeitszeit und Zuschläge einzeln ab. Ferien werden tatsächlich bezogen.',
	'Hourly wages\nGross hourly wage in CHF: {{pricing.hourlyRate}}. Supplements, vacation pay, any thirteenth salary and pay date: {{terms.payment}}. We itemize hours and supplements. Vacation is taken as time off.',
];
const vehicle: Clause = [
	'Fahrten und Schäden\nZugelassene Fahrten, Nutzungsgrenzen, Versicherung und Vorgehen bei Schäden: {{terms.coverage}}. Sie fahren nur mit gültigem Ausweis und verkehrssicherem Fahrzeug. Dokumentieren Sie Dienstfahrten und melden Sie Unfälle oder Defekte unverzüglich. Wir klären die Verantwortung im Einzelfall.',
	'Trips and damage\nPermitted trips, restrictions, insurance and damage procedure: {{terms.coverage}}. Drive only with a valid license and roadworthy vehicle. Record business trips and report accidents or defects promptly. Responsibility is assessed individually.',
];
function hr(key: string, title: Clause, ...sections: Clause[]): Draft {
	return {
		key: 'hr-' + key,
		scope: 'hr',
		title,
		bilateral: true,
		sections: [...sections, contact],
		recommended: key === 'monthly' || key === 'confidentiality',
	};
}
export const personnel = [
	hr(
		'monthly',
		['Arbeitsvertrag im Monatslohn', 'Monthly salary employment contract'],
		work,
		[
			'Vergütung\nBruttomonatslohn für das vereinbarte Pensum, Zuschläge und allfälliger 13. Monatslohn in CHF: {{terms.price}}. Auszahlungsweise und Termin: {{terms.payment}}.',
			'Compensation\nGross monthly salary for the agreed hours, supplements and any thirteenth salary in CHF: {{terms.price}}. Payment method and date: {{terms.payment}}.',
		],
		conditions,
		secrecy,
	),
	hr('hourly', ['Arbeitsvertrag im Stundenlohn', 'Hourly employment contract'], work, hourly, conditions, secrecy),
	hr(
		'relief',
		['Arbeitsvertrag für Springer und Aushilfen', 'Relief staff employment contract'],
		work,
		[
			'Einsätze\nGarantierter Umfang, Verfügbarkeit, Vorlauf und Entschädigung bei Absage: {{terms.minimum}}. Wir bestätigen jede Schicht und organisieren die Übergabe. Zusätzlich angebotene Dienste ausserhalb vereinbarter Verpflichtungen dürfen Sie ablehnen.',
			'Assignments\nGuaranteed hours, availability, notice and compensation for cancellation: {{terms.minimum}}. We confirm each shift and arrange handover. You may decline extra shifts beyond agreed duties.',
		],
		hourly,
		conditions,
		secrecy,
	),
	hr(
		'intern',
		['Praktikumsvertrag', 'Internship agreement'],
		work,
		[
			'Ausbildung\nLernziele, Begleitung, Beurteilung und Abschlussnachweis: {{terms.plan}}. Tätigkeiten richten sich nach dem Ausbildungsstand und erfolgen unter geeigneter Aufsicht. Bruttolohn in CHF, Zulagen und Auszahlung: {{terms.payment}}.',
			'Training\nLearning goals, supervision, assessment and final certificate: {{terms.plan}}. Duties reflect training level and are appropriately supervised. Gross wages in CHF, allowances and payment: {{terms.payment}}.',
		],
		conditions,
		secrecy,
	),
	hr('confidentiality', ['Schweigepflicht und Datenschutz', 'Professional secrecy and data protection'], secrecy, [
		'Schutzmassnahmen\nZulässige Systeme und Berechtigungen: {{terms.access}}. Wir schulen Sie und passen Rechte bei Aufgabenwechsel an. Prüfen Sie Empfänger vor dem Versand. Private Kopien und gemeinsame Passwörter sind untersagt. Bei Verlust oder Fehlversand informieren Sie sofort {{terms.emergency}} und unterstützen die Abklärung.',
		'Safeguards\nPermitted systems and rights: {{terms.access}}. We train you and adjust rights when duties change. Verify recipients before sending. Personal copies and shared passwords are prohibited. Immediately report loss or misdelivery to {{terms.emergency}} and assist in the review.',
	]),
	hr(
		'fleet',
		['Dienstfahrzeug', 'Company vehicle agreement'],
		[
			'Übernahme\nFahrzeug, Zubehör, Zustand und Kilometerstand: {{terms.inventory}}. Privatnutzung, Treibstoff und Unterhalt: {{terms.price}}. Rückgabe mit Schlüsseln, Papieren und Zustandsprotokoll: {{terms.return}}.',
			'Handover\nVehicle, accessories, condition and mileage: {{terms.inventory}}. Personal use, fuel and maintenance: {{terms.price}}. Return with keys, papers and condition report: {{terms.return}}.',
		],
		vehicle,
		duration,
	),
	hr(
		'mileage',
		['Privatfahrzeug im Dienst', 'Personal vehicle for work'],
		[
			'Nutzung und Ersatz\nVereinbartes Fahrzeug und dienstlicher Bedarf: {{terms.inventory}}. Kilometeransatz, Parkkosten und Abrechnung: {{terms.payment}}. Reichen Sie die Fahrten mit Datum, Zweck und Distanz ein. Wir prüfen die Auslagen und erstatten notwendige Kosten. Bei Ausfall stimmen wir eine Alternative ab.',
			'Use and reimbursement\nAgreed vehicle and business need: {{terms.inventory}}. Mileage rate, parking and settlement: {{terms.payment}}. Submit date, purpose and distance for each journey. We review and reimburse necessary expenses. If unavailable we arrange an alternative.',
		],
		vehicle,
		duration,
	),
	hr(
		'devices',
		['Diensthandy- und Geräteübergabe', 'Work device handover'],
		[
			'Empfang und Nutzung\nGeräte, Inventarnummern, Zubehör und Zustand: {{terms.inventory}}. Erlaubte Nutzung, Support und Kosten: {{terms.access}}. Sie verwenden die Gerätesperre und freigegebene Anwendungen. Bei Verlust informieren Sie sofort {{terms.emergency}} zur Sperrung. Rückgabe und kontrollierte Datenlöschung: {{terms.return}}.',
			'Receipt and use\nDevices, asset numbers, accessories and condition: {{terms.inventory}}. Permitted use, support and costs: {{terms.access}}. Use screen locks and approved apps. Report loss immediately to {{terms.emergency}} for blocking. Return and controlled erasure: {{terms.return}}.',
		],
		secrecy,
	),
	hr(
		'training',
		['Weiterbildungsvereinbarung', 'Continuing education agreement'],
		[
			'Ausbildung und Freistellung\nAnbieter, Kurs, Ziel und Abschluss: {{terms.services}}. Unterricht, Lernzeit und Anrechnung als Arbeitszeit: {{terms.schedule}}. Wir ermöglichen die vereinbarte Teilnahme. Sie informieren uns über Änderungen und reichen den Abschlussnachweis ein.',
			'Education and leave\nProvider, course, goal and qualification: {{terms.services}}. Classes, study time and credited work time: {{terms.schedule}}. We enable agreed attendance. Notify us of changes and provide evidence of completion.',
		],
		[
			'Kosten\nKostenaufteilung in CHF, Spesen und Zahlungszeitpunkte: {{terms.payment}}. Bei Abbruch klären wir die Gründe und stornierbare Kosten. Diese Vereinbarung begründet keine Rückzahlungspflicht für übernommene Kosten.',
			'Costs\nAllocation of costs in CHF, expenses and payment dates: {{terms.payment}}. If discontinued we review the reasons and recoverable costs. This agreement creates no duty to repay employer contributions.',
		],
		duration,
	),
	hr(
		'standby',
		['Nacht- und Pikettdienst', 'Night and on-call duties'],
		[
			'Dienst und Erreichbarkeit\nDienstform, Ort, Zeiten und Reaktionsfrist: {{terms.schedule}}. Aufgaben, Übergabe und Eskalation: {{terms.emergency}}. Wir planen Ablösung und Ruhezeiten und prüfen nötige Bewilligungen vor dem Einsatz. Melden Sie eine Verhinderung sofort der Einsatzleitung.',
			'Duty and availability\nDuty type, location, hours and response time: {{terms.schedule}}. Duties, handover and escalation: {{terms.emergency}}. We plan relief and rest and check necessary permits in advance. Notify scheduling immediately if unavailable.',
		],
		[
			'Zeiterfassung und Ausgleich\nErfassen Sie Bereitschaft, effektive Einsätze, Wegzeiten und Unterbrüche getrennt. Vergütung, Zuschläge und Zeitausgleich: {{terms.payment}}. Zwingende Vorschriften und verbindliche Gesamtarbeitsverträge bleiben vorbehalten.',
			'Records and compensation\nRecord standby, actual work, travel and interruptions separately. Pay, supplements and compensatory time: {{terms.payment}}. Mandatory rules and binding collective agreements remain applicable.',
		],
		duration,
	),
];
