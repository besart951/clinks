import {
	channels,
	contact,
	duration,
	endCare,
	exchange,
	loan,
	payment,
	visits,
	voluntary,
	type Clause,
	type Draft,
} from './clauses.ts';

const cancellations: Clause = [
	'Absagen und Ausfälle\nBitte melden Sie Absagen oder Verspätungen sofort über den bestätigten Buchungsweg oder direkt der Praxis. Die vereinbarte Frist vor dem Termin beträgt {{booking.cancellationHours}} Stunden. Bei einer schuldhaft versäumten oder zu spät abgesagten Sitzung können wir den tatsächlichen, nicht anderweitig gedeckten Ausfall höchstens bis zum zuvor mitgeteilten Preis der geplanten Behandlung privat verrechnen. Bei unverschuldeter Verhinderung fällt keine Gebühr an. Wir stellen Ausfälle keiner Versicherung in Rechnung.',
	'Cancellations and missed visits\nPlease report cancellations or delays immediately through the confirmed booking channel or directly to the practice. The agreed notice period is {{booking.cancellationHours}} hours before the appointment. If you are responsible for a missed visit or late cancellation, we may privately bill the actual loss we could not offset, up to the price disclosed in advance for the planned treatment. No charge applies if you were prevented through no fault of your own. We never bill insurers for missed visits.',
];
const training: Clause = [
	'Einweisung und Sicherheit\nDie Fachperson erklärt die Übungen und die sichere Bedienung der Geräte. Nutzen Sie nur freigegebene Geräte im vereinbarten Umfang. Melden Sie Beschwerden, gesundheitliche Veränderungen und Defekte vor der weiteren Nutzung. Die Praxis prüft die Situation mit Ihnen und passt das Angebot an.',
	'Instruction and safety\nA professional explains the exercises and safe use of equipment. Use only equipment cleared for you and within agreed limits. Report discomfort, health changes and defects before further use. The practice reviews the situation with you and adjusts the program.',
];
export const physio: Draft[] = [
	{
		key: 'physio-treatment-v2',
		scope: 'physio',
		title: ['Behandlungsvertrag', 'Physiotherapy treatment agreement'],
		recommended: true,
		sections: [
			[
				'Auftrag und Ziele\n{{practice.name}} übernimmt Ihre physiotherapeutische Abklärung und die gemeinsam vereinbarte Behandlung. Beim ersten Termin besprechen wir Ihre Beschwerden, Ziele, die geplanten Massnahmen und die voraussichtliche Dauer. Wir dokumentieren den Behandlungsplan, prüfen den Verlauf mit Ihnen und vereinbaren Änderungen gemeinsam. Ein bestimmter Erfolg ist nicht zugesichert.',
				'Scope and goals\n{{practice.name}} provides your physiotherapy assessment and agreed treatment. At the first visit we discuss your concerns, goals, planned measures and expected duration. We document the treatment plan, review progress with you and agree on changes together. No specific result is guaranteed.',
			],
			[
				'Ihre Entscheidung\nWir erläutern Nutzen, Risiken und Alternativen vor der jeweiligen Massnahme. Sie können Fragen stellen, einzelne Massnahmen ablehnen und Ihre Zustimmung jederzeit zurückziehen. Bitte informieren Sie uns über relevante Veränderungen und bringen Sie vorhandene Verordnungen und Berichte mit.',
				'Your choice\nWe explain benefits, risks and alternatives before each measure. You can ask questions, decline individual measures and withdraw consent at any time. Please tell us about relevant changes and bring any prescriptions and reports.',
			],
			[
				'Verordnung und Kosten\nWir klären mit Ihnen den Abrechnungsweg und prüfen vorhandene Verordnungen. Wir rechnen erbrachte versicherte Leistungen gemäss anwendbarem Tarif ab. Eine Verordnung allein garantiert keine Kostendeckung. Ihre gesetzliche Kostenbeteiligung bleibt vorbehalten. Private Leistungen und deren Preis vereinbaren wir vorab separat. Für die Zahlung gilt die auf der Rechnung ausgewiesene Frist.',
				'Referral and costs\nWe clarify billing with you and check any prescriptions. We bill covered services actually provided under the applicable tariff. A prescription alone does not guarantee coverage. Statutory cost sharing may apply. Private services and their price are agreed separately in advance. The payment deadline appears on the invoice.',
			],
			cancellations,
			[
				'Vertraulichkeit und Abschluss\nWir führen eine vertrauliche Behandlungsakte. Auf Anfrage erhalten Sie Einsicht und können unrichtige Angaben berichtigen lassen. Über Datenempfänger informieren wir gesondert und holen nötige Einwilligungen ein. Sie können die Behandlung jederzeit beenden. Bei einem Abschluss besprechen wir nötige Folgeschritte und rechnen erbrachte Leistungen ab. Für Fragen und Beschwerden erreichen Sie die Praxis über die Kontaktdaten der Terminbestätigung.',
				'Confidentiality and completion\nWe keep a confidential treatment record. You may request access and correction of inaccurate information. We identify recipients separately and obtain necessary consents. You may end treatment at any time. At completion we discuss follow-up and bill for services provided. For questions or complaints use the practice details in your appointment confirmation.',
			],
		],
	},
	{
		key: 'physio-privacy-v2',
		scope: 'physio',
		title: [
			'Einwilligung zum Informationsaustausch in der Physiotherapie',
			'Consent to exchange physiotherapy information',
		],
		sections: [exchange, channels, duration, voluntary],
	},
	{
		key: 'physio-appointments',
		scope: 'physio',
		title: ['Termin- und Ausfallvereinbarung', 'Appointment and cancellation agreement'],
		sections: [
			[
				'Reservation\nWir reservieren die bestätigte Zeit persönlich für Sie. Vereinbarter Behandlungspreis in CHF und Berechnungsgrundlage für einen Ausfall: {{terms.price}}. Absagen nehmen wir über {{terms.contact}} entgegen und bestätigen sie auf Wunsch.',
				'Reservation\nWe reserve the confirmed time for you personally. Agreed treatment price in CHF and basis for calculating a loss: {{terms.price}}. We accept cancellations via {{terms.contact}} and confirm them on request.',
			],
			cancellations,
			[
				'Verspätung und Ersatztermin\nBei Verspätung prüfen wir, ob die verbleibende Zeit für eine sinnvolle Behandlung reicht. Wir rechnen der Versicherung nur erbrachte Leistungen ab. Müssen wir einen Termin verlegen, bieten wir Ihnen ohne Ausfallkosten einen Ersatz an. Einwände zu einer Rechnung prüfen wir anhand der Buchung und der gemeldeten Umstände.',
				'Delays and rescheduling\nIf you arrive late, we assess whether meaningful treatment is possible in the remaining time. We only bill insurers for services provided. If we reschedule, we offer a replacement without a cancellation charge. We review disputed bills against the booking and the circumstances reported.',
			],
		],
	},
	{
		key: 'physio-private',
		scope: 'physio',
		title: ['Selbstzahlervereinbarung', 'Self-pay agreement'],
		bilateral: true,
		sections: [
			[
				'Privater Auftrag\nSie wählen folgende Leistungen mit Anzahl und Dauer der Sitzungen: {{terms.services}}. Diese Leistungen stellen wir Ihnen direkt in Rechnung. Eine Erstattung durch Dritte ist nicht zugesichert. Wir trennen private Leistungen von tariflich abgerechneten Behandlungen und verrechnen dieselbe Leistung nur einmal.',
				'Private services\nYou choose the following services, number and duration of sessions: {{terms.services}}. We bill you directly. Reimbursement by others is not guaranteed. We separate private services from tariff-based treatment and bill each service only once.',
			],
			payment,
			cancellations,
			endCare,
			contact,
		],
	},
	{
		key: 'physio-mtt',
		scope: 'physio',
		title: ['Medizinische Trainingstherapie (MTT)', 'Medical training therapy (MTT)'],
		bilateral: true,
		sections: [
			[
				'Therapieplan\nZuweisende Stelle: {{physio.referringDoctor}}. Verordnung, Ziele, Planstand und Überprüfungstermin: {{terms.plan}}. Trainingstermine, betreute Zeiten und selbständige Einheiten: {{terms.schedule}}. Wir protokollieren die Teilnahme und überprüfen die Belastung gemeinsam.',
				'Therapy plan\nReferring provider: {{physio.referringDoctor}}. Prescription, goals, plan version and review date: {{terms.plan}}. Schedule, supervised periods and independent sessions: {{terms.schedule}}. We record attendance and review the training load together.',
			],
			training,
			[
				'Deckung und Abschluss\nBestätigter Leistungsumfang, Kostenträger und eigener Anteil: {{terms.coverage}}. Wir prüfen Änderungen der Deckung vor der Fortsetzung. Nach der Schlussbesprechung endet die Serie. Eine private Fortführung vereinbaren wir gesondert.',
				'Coverage and completion\nConfirmed services, payer and personal share: {{terms.coverage}}. We check any changes in coverage before proceeding. The series ends after the final review. Private continuation requires a separate agreement.',
			],
			duration,
			endCare,
			contact,
		],
	},
	{
		key: 'physio-membership',
		scope: 'physio',
		title: ['Trainingsabonnement', 'Exercise membership'],
		bilateral: true,
		sections: [
			[
				'Zugang\nPersönliches Angebot, Standort, Nutzungszeiten und Betreuung: {{terms.services}}. Der Zugang ist persönlich. Melden Sie den Verlust des Ausweises sofort zur Sperrung. Dieses private Training umfasst keine verordnete Therapie.',
				'Access\nPersonal program, site, hours and supervision: {{terms.services}}. Access is personal. Please report a lost pass immediately for blocking. This private exercise program excludes prescribed therapy.',
			],
			training,
			duration,
			payment,
			[
				'Pause und Ende\nBedingungen für Pausen, vorzeitiges Ende und anteilige Rückerstattung: {{terms.termination}}. Bei längerer Schliessung bieten wir eine entsprechende Verlängerung oder anteilige Erstattung an. Das Abo endet ohne automatische Verlängerung. Geben Sie den Ausweis am letzten Nutzungstag zurück.',
				'Pause and expiry\nConditions for suspension, early termination and prorated refunds: {{terms.termination}}. For prolonged closures we offer an equivalent extension or prorated refund. Membership expires without automatic renewal. Return your pass on the final day.',
			],
			contact,
		],
	},
	{
		key: 'physio-home',
		scope: 'physio',
		title: ['Vereinbarung für Hausbesuche', 'Home physiotherapy agreement'],
		bilateral: true,
		sections: [
			[
				'Behandlung zu Hause\nWir ergänzen den Behandlungsvertrag um Hausbesuche für folgende Massnahmen: {{terms.services}}. Bitte sorgen Sie für einen zugänglichen, geeigneten Platz und weisen Sie auf besondere Gefahren hin. Wir prüfen gemeinsam, ob die Behandlung vor Ort sicher möglich ist.',
				'Care at home\nWe supplement the treatment agreement with home visits for these measures: {{terms.services}}. Please provide accessible, suitable space and flag hazards. Together we assess whether treatment at home is safe.',
			],
			visits,
			[
				'Anfahrt und Deckung\nVerordnung, bestätigte Wegentschädigung und allfällige vorab vereinbarte private Kosten: {{terms.coverage}}. Wir legen zusätzliche Kosten vor dem Besuch offen und vermeiden doppelte Abrechnung. Eine Schlüsselübergabe halten wir separat fest.',
				'Travel and coverage\nPrescription, confirmed travel allowance and any private costs agreed in advance: {{terms.coverage}}. We disclose additional costs before visiting and avoid duplicate billing. We record key handover separately.',
			],
			cancellations,
			endCare,
			contact,
		],
	},
	{
		key: 'physio-course',
		scope: 'physio',
		title: ['Gruppentherapie und Kurse', 'Group therapy and courses'],
		bilateral: true,
		sections: [
			[
				'Anmeldung\nKurs, Zielgruppe, Leitung und Leistungsumfang: {{terms.services}}. Ort, Termine und Gruppengrösse: {{terms.schedule}}. Wir klären die Teilnahmevoraussetzungen mit Ihnen individuell. Bitte respektieren Sie die Privatsphäre der Gruppe. Aufnahmen und die Weitergabe persönlicher Angaben anderer Teilnehmender sind untersagt.',
				'Enrollment\nCourse, target group, instructor and scope: {{terms.services}}. Location, dates and group size: {{terms.schedule}}. We discuss eligibility with you individually. Respect the privacy of the group. Recording or sharing personal details of other participants is prohibited.',
			],
			training,
			payment,
			[
				'Rücktritt und Ausfall\nFür Abmeldung, versäumte Einheiten und Ersatztermine gilt: {{terms.termination}}. Bei Absage durch die Praxis bieten wir Ersatz oder erstatten den Preis der ausgefallenen Einheiten. Nicht wahrgenommene Einheiten werden keinem Versicherer belastet.',
				'Withdrawal and cancellation\nWithdrawal, missed sessions and make-up arrangements: {{terms.termination}}. If we cancel, we offer a replacement or refund the missed sessions. We do not bill insurers for missed sessions.',
			],
			contact,
		],
	},
	{
		key: 'physio-loan',
		scope: 'physio',
		title: ['Leihvertrag für Therapiegeräte', 'Therapy equipment loan'],
		bilateral: true,
		sections: loan,
	},
	{
		key: 'physio-recording',
		scope: 'physio',
		title: ['Einwilligung zu therapeutischen Foto- und Videoaufnahmen', 'Consent to clinical photos and video'],
		sections: [
			[
				'Aufnahmen\nIch erlaube {{practice.name}} folgende Aufnahmen und Körperausschnitte: {{terms.data}}. Sie dienen nur diesem therapeutischen Zweck: {{terms.purpose}}. Ich kann die Aufnahme jederzeit stoppen. Werbung, Veröffentlichung, Forschung und Schulung sind ausgeschlossen.',
				'Recordings\nI permit {{practice.name}} to capture these images and body areas: {{terms.data}}. Use is restricted to this therapeutic purpose: {{terms.purpose}}. I may stop recording at any time. Advertising, publication, research and training are excluded.',
			],
			[
				'Zugriff und Löschung\nZugriff haben ausschliesslich: {{terms.recipients}}. Geschützter Speicherort, Aufbewahrungsdauer und Löschverfahren: {{terms.retention}}. Nach Widerruf endet die freiwillige Nutzung. Wir löschen Aufnahmen, soweit keine Pflicht zur Aufbewahrung besteht, und beschränken andernfalls den Zugriff.',
				'Access and deletion\nAccess is limited to: {{terms.recipients}}. Secure storage location, retention and deletion procedure: {{terms.retention}}. Optional use ends on withdrawal. We delete recordings unless retention is required, in which case we restrict access.',
			],
			voluntary,
		],
	},
];
