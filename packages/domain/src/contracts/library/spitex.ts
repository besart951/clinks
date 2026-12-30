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
	type Draft,
} from './clauses.ts';

export const spitex: Draft[] = [
	{
		key: 'spitex-care-v2',
		scope: 'spitex',
		title: ['Pflegevertrag', 'Home nursing agreement'],
		recommended: true,
		bilateral: true,
		sections: [
			[
				'Pflegeauftrag\nAb {{care.startDate}} übernimmt {{practice.name}} die gemeinsam abgeklärten Aufgaben gemäss Pflegeplan: {{terms.services}}. Ihre Bezugsperson ist {{care.referencePerson}}. Wir überprüfen den Bedarf regelmässig und bei Veränderungen mit Ihnen. Anpassungen an Umfang und Kosten besprechen wir vorab.',
				'Care engagement\nFrom {{care.startDate}}, {{practice.name}} provides the jointly assessed care in the care plan: {{terms.services}}. Your named contact is {{care.referencePerson}}. We review your needs with you regularly and when circumstances change. We discuss changes to scope and cost in advance.',
			],
			visits,
			[
				'Mitwirkung und Sicherheit\nWir erklären Massnahmen vor der Durchführung. Sie entscheiden über jede Massnahme und können sie ablehnen. Bitte teilen Sie uns relevante Veränderungen, Spitalaufenthalte und Risiken im Haushalt mit. Die geplanten Besuche bieten keine durchgehende Überwachung. Für dringliche Situationen vereinbaren wir: {{terms.emergency}}.',
				'Participation and safety\nWe explain measures in advance. You decide on each measure and may decline it. Please tell us about relevant changes, hospital stays and hazards at home. Scheduled visits do not provide continuous supervision. Agreed arrangements for urgent situations: {{terms.emergency}}.',
			],
			[
				'Kosten und Abrechnung\nWir weisen die tatsächlich erbrachten Pflegeleistungen aus. Beiträge der obligatorischen Krankenpflegeversicherung, kantonal geregelte Restfinanzierung und Ihr Anteil werden getrennt berücksichtigt. Für Sie gilt nach aktueller Abklärung: {{care.patientContribution}}. Franchise und Selbstbehalt können hinzukommen. Zahlungsweg und Frist: {{terms.payment}}. Hauswirtschaft und private Zusatzleistungen vereinbaren wir separat.',
				'Costs and billing\nWe itemize nursing services actually provided. Mandatory health insurance contributions, residual funding under cantonal rules and your share are accounted for separately. Your assessed share: {{care.patientContribution}}. Deductibles and coinsurance may also apply. Payment method and deadline: {{terms.payment}}. Household assistance and private extras are agreed separately.',
			],
			[
				'Dokumentation\nWir dokumentieren die Einsätze vertraulich. Zugriff erhalten zuständige Mitarbeitende im erforderlichen Umfang. Wir informieren über Empfänger und Zweck einer Weitergabe und holen erforderliche Einwilligungen gesondert ein. Sie können Einsicht und die Berichtigung unrichtiger Angaben verlangen.',
				'Records\nWe keep visits confidential and limit staff access to what their duties require. We explain the purpose and recipients of disclosures and seek any necessary consent separately. You can request access and correction of inaccurate details.',
			],
			endCare,
			contact,
		],
	},
	{
		key: 'spitex-household',
		scope: 'spitex',
		title: ['Betreuungs- und Hauswirtschaftsvertrag', 'Home support and housekeeping agreement'],
		bilateral: true,
		sections: [
			[
				'Aufgaben\nAb {{care.startDate}} unterstützen wir Sie bei folgenden Tätigkeiten: {{terms.services}}. Sie stellen die vereinbarten Hilfsmittel und sichere Arbeitsbedingungen bereit. Gefährliche Arbeiten lehnen wir ab und suchen gemeinsam eine Alternative. Pflege und die Verwaltung von Geld bedürfen einer getrennten Vereinbarung.',
				'Tasks\nFrom {{care.startDate}} we assist with these tasks: {{terms.services}}. You provide agreed supplies and safe working conditions. We decline hazardous work and seek alternatives together. Nursing and handling money require separate arrangements.',
			],
			visits,
			[
				'Privater Aufwand\nStundenansatz in CHF: {{pricing.hourlyRate}}. Mindestdauer, Abrechnungseinheit und Wegkosten: {{terms.minimum}}. Wir erfassen die Einsatzzeit und stellen sie Ihnen in Rechnung. Eine Beteiligung Dritter berücksichtigen wir nach Bestätigung. Zahlungsbedingungen: {{terms.payment}}.',
				'Private costs\nHourly rate in CHF: {{pricing.hourlyRate}}. Minimum visit, billing unit and travel costs: {{terms.minimum}}. We record and invoice your service time. We account for third-party contributions once confirmed. Payment terms: {{terms.payment}}.',
			],
			endCare,
			contact,
		],
	},
	{
		key: 'spitex-keys',
		scope: 'spitex',
		title: ['Schlüsselübergabevertrag', 'Key handover agreement'],
		bilateral: true,
		sections: [
			[
				'Empfang\nSie übergeben {{practice.name}} folgende Schlüssel oder Zutrittsmittel mit Anzahl und Kennzeichnung: {{terms.inventory}}. Übergabe, Datum und Zustand: {{terms.handover}}. Zugangscodes werden getrennt geschützt und gehören nicht in diese Urkunde.',
				'Receipt\nYou give {{practice.name}} these keys or access devices with quantities and identifiers: {{terms.inventory}}. Handover, date and condition: {{terms.handover}}. Access codes are protected separately and must stay out of this document.',
			],
			[
				'Zutritt\nOrt, berechtigte Personen und erlaubte Situationen: {{terms.access}}. Mitarbeitende kündigen den Eintritt an und nutzen den Zugang nur für den vereinbarten Einsatz. Wir verwahren Schlüssel verschlossen, getrennt von der Adresse, protokollieren Entnahmen und fertigen keine Kopien an.',
				'Entry\nPremises, authorized personnel and permitted circumstances: {{terms.access}}. Staff announce entry and use access only for agreed visits. We keep keys locked away separately from addresses, log withdrawals and make no copies.',
			],
			[
				'Verlust und Rückgabe\nBei Verlust oder Missbrauch informieren wir Sie unverzüglich und koordinieren Schutzmassnahmen. Wir klären die Kosten nach Ursache und Verantwortung. Sie können die Zutrittserlaubnis jederzeit widerrufen. Bei Widerruf oder Auftragsende geben wir alle Zutrittsmittel gegen Empfangsbestätigung zurück. Rückgabe an: {{terms.return}}.',
				'Loss and return\nWe notify you immediately of loss or misuse and coordinate protective measures. Costs are assessed according to cause and responsibility. You may revoke access at any time. On revocation or termination we return all items against a receipt. Return arrangements: {{terms.return}}.',
			],
			contact,
		],
	},
	{
		key: 'spitex-exchange',
		scope: 'spitex',
		title: ['Einwilligung zum Informationsaustausch in der Pflege', 'Consent to exchange nursing information'],
		sections: [exchange, channels, duration, voluntary],
	},
	{
		key: 'spitex-mandate-v2',
		scope: 'spitex',
		title: ['Administrative Vollmacht', 'Limited administrative authorization'],
		sections: [
			[
				'Bevollmächtigung\nIch bevollmächtige {{terms.representative}}, mich gegenüber folgenden Stellen zu vertreten: {{terms.recipients}}. Der Auftrag ist beschränkt auf diese Angelegenheit und Handlungen: {{terms.purpose}}.',
				'Appointment\nI authorize {{terms.representative}} to represent me before these organizations: {{terms.recipients}}. This mandate is limited to this matter and these actions: {{terms.purpose}}.',
			],
			[
				'Grenzen\nFür diesen Auftrag dürfen ausschliesslich folgende Angaben eingeholt und weitergegeben werden: {{terms.data}}. Die bevollmächtigte Person informiert mich über den Verlauf und gibt mir Kopien der Korrespondenz. Untervollmachten, medizinische Entscheidungen, Geldbezüge, Vergleiche und neue Zahlungspflichten sind ausgeschlossen.',
				'Limits\nOnly these details may be requested or shared for this purpose: {{terms.data}}. The representative keeps me informed and gives me copies of correspondence. Delegation, medical decisions, withdrawals, settlements and new payment obligations are excluded.',
			],
			duration,
			[
				'Widerruf\nIch kann jederzeit widerrufen und informiere die bevollmächtigte Person und die betroffenen Stellen. Bei Ende werden Originale zurückgegeben und offene Fristen mitgeteilt. Kontakt: {{terms.contact}}.',
				'Revocation\nI may revoke this authority at any time and notify the representative and affected organizations. When it ends, originals are returned and pending deadlines communicated. Contact: {{terms.contact}}.',
			],
		],
	},
	{
		key: 'spitex-medication',
		scope: 'spitex',
		title: ['Vereinbarung zum Medikamentenmanagement', 'Medication management agreement'],
		bilateral: true,
		sections: [
			[
				'Grundlage\nMassgebend ist der aktuelle, fachlich geprüfte Medikationsplan. Referenz und Stand bei Beginn: {{terms.plan}}. Diese Vereinbarung regelt Zuständigkeiten. Sie enthält keine Verordnung und ändert keine Dosierungen.',
				'Basis\nThe current professionally verified medication plan governs. Reference and version at start: {{terms.plan}}. This agreement assigns responsibilities. It does not prescribe medication or change doses.',
			],
			[
				'Verantwortung\nBestellung, Abholung, Lagerung, Richten, Abgabe, Eigenanteil und Entsorgung sind wie folgt aufgeteilt: {{terms.services}}. Wir dokumentieren übernommene Schritte und Abweichungen. Bitte melden Sie neue Verordnungen, weitere Präparate und Änderungen unmittelbar.',
				'Responsibilities\nOrdering, collection, storage, preparation, administration, self-management and disposal are assigned as follows: {{terms.services}}. We record our actions and any deviations. Please report new prescriptions, additional products and changes promptly.',
			],
			[
				'Abweichungen\nBei Widersprüchen klärt die zuständige Fachperson das Vorgehen mit der verordnenden Stelle. Für fehlende Präparate, verweigerte Einnahme oder ungewöhnliche Beobachtungen gilt folgender Meldeweg: {{terms.emergency}}. Die Abrechnung richtet sich nach dem Pflegevertrag. Bei Abschluss übergeben wir Plan und Bestände dokumentiert.',
				'Discrepancies\nWhere instructions conflict, the responsible professional consults the prescriber. Reporting route for missing medication, refusal or unusual observations: {{terms.emergency}}. Billing follows the nursing agreement. At the end we document handover of the plan and supplies.',
			],
			duration,
			contact,
		],
	},
	{
		key: 'spitex-private',
		scope: 'spitex',
		title: ['Private Zusatzleistungen', 'Private additional services'],
		bilateral: true,
		sections: [
			[
				'Zusatzauftrag\nSie bestellen freiwillig folgende Leistungen ausserhalb des vereinbarten Pflegeumfangs: {{terms.services}}. Wir trennen sie im Leistungsnachweis von versicherten Pflegeleistungen. Sie tragen die vereinbarten Kosten, soweit keine Drittstelle deren Übernahme bestätigt. Ein Verzicht lässt die vereinbarte Pflege unberührt.',
				'Additional request\nYou voluntarily request these services beyond the agreed nursing scope: {{terms.services}}. We record them separately from covered care. You pay the agreed cost unless a third party confirms coverage. Declining extras does not affect agreed care.',
			],
			visits,
			payment,
			endCare,
			contact,
		],
	},
	{
		key: 'spitex-purchases',
		scope: 'spitex',
		title: ['Bargeld- und Einkaufsvereinbarung', 'Cash and shopping agreement'],
		bilateral: true,
		sections: [
			[
				'Einkaufsauftrag\nErlaubte Einkäufe und beauftragte Personen: {{terms.services}}. Höchstbetrag pro Einkauf und Zeitraum in CHF: {{terms.limit}}. Für Überschreitungen und Ersatzprodukte holen wir vorab Ihre Zustimmung ein. Bankkarten, PIN und Kontovollmachten nehmen wir nicht entgegen.',
				'Shopping mandate\nPermitted purchases and designated people: {{terms.services}}. Limit in CHF per purchase and period: {{terms.limit}}. We obtain approval before exceeding limits or making substitutions. We do not accept bank cards, PINs or account authority.',
			],
			[
				'Nachweis\nÜbergabe von Bargeld und Abrechnungsrhythmus: {{terms.handover}}. Wir zählen Geld gemeinsam, halten Betrag und Datum fest und verwahren es getrennt. Sie erhalten Belege und Restgeld gegen Bestätigung. Differenzen melden wir sofort, dokumentieren sie und klären sie gemeinsam.',
				'Accounting\nCash handover and reconciliation schedule: {{terms.handover}}. We count cash together, record amount and date and keep funds separate. You confirm that you have received the purchase slips and change. We report, record and reconcile discrepancies promptly.',
			],
			[
				'Abschluss\nSie können den Auftrag jederzeit widerrufen. Bei Ende legen wir eine Schlussabrechnung vor und geben Restbeträge und Originalbelege zurück. Die Arbeitszeit wird gemäss Betreuungsvertrag separat abgerechnet.',
				'Completion\nYou may cancel at any time. On completion we provide a final statement and return balances and original receipts. Work time is billed separately under the support agreement.',
			],
			contact,
		],
	},
	{
		key: 'spitex-loan',
		scope: 'spitex',
		title: ['Leihvertrag für Hilfsmittel', 'Care equipment loan'],
		bilateral: true,
		sections: loan,
	},
	{
		key: 'spitex-night',
		scope: 'spitex',
		title: ['Nachtbetreuung und Sitzwache', 'Overnight support and bedside attendance'],
		bilateral: true,
		sections: [
			[
				'Auftrag und Präsenz\nArt der Wache, vereinbarte Unterstützung, Pausenvertretung und Grenzen der Beobachtung: {{terms.services}}. Wir halten Beobachtungen und Einsätze fest und stimmen den Bericht bei Schichtende mit Ihnen ab. Pflegehandlungen bedürfen eines entsprechenden Pflegeauftrags.',
				'Assignment and presence\nType of attendance, agreed support, break coverage and limits of observation: {{terms.services}}. We record observations and interventions and agree on a handover report with you at shift end. Nursing tasks require a corresponding care assignment.',
			],
			visits,
			[
				'Besondere Ereignisse\nKontaktfolge, Vorgehen bei Veränderungen und Übergabe am Morgen: {{terms.emergency}}. Droht eine Wache auszufallen, informieren wir Sie umgehend und vereinbaren gemeinsam eine sichere Überbrückung.',
				'Unexpected events\nOrder of contacts, response to changes and morning handover: {{terms.emergency}}. If attendance is at risk, we notify you promptly and arrange safe interim support together.',
			],
			payment,
			endCare,
			contact,
		],
	},
];
