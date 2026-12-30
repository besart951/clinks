import type { ContractScope } from '../contracts.ts';

export type Clause = readonly [de: string, en: string];
export type Draft = {
	key: string;
	scope: ContractScope;
	title: Clause;
	sections: Clause[];
	recommended?: boolean;
	bilateral?: boolean;
};

export const contact: Clause = [
	'Anliegen und Beschwerden\nFür Fragen, Korrekturen oder Beschwerden wenden Sie sich an {{terms.contact}}. Wir prüfen das Anliegen vertraulich und teilen Ihnen das Ergebnis mit. Sie erhalten eine Kopie dieser Vereinbarung.',
	'Questions and complaints\nFor questions, corrections or complaints, contact {{terms.contact}}. We review concerns in confidence and tell you the outcome. You receive a copy of this agreement.',
];
export const duration: Clause = [
	'Geltungsdauer\nVereinbarter Zeitraum oder Endereignis: {{terms.duration}}. Änderungen halten wir gemeinsam fest. Die Parteien informieren einander frühzeitig, wenn die Durchführung nicht mehr möglich ist.',
	'Term\nAgreed period or event ending the arrangement: {{terms.duration}}. We record changes together. Each party gives early notice if performance becomes impossible.',
];
export const payment: Clause = [
	'Rechnung und Zahlung\nPreis in CHF, Zuschläge und Nebenkosten: {{terms.price}}. Zahlungsweise und Fälligkeit: {{terms.payment}}. Weitere kostenpflichtige Leistungen setzen Ihre vorherige Zustimmung voraus. Bitte melden Sie Unstimmigkeiten, damit wir die Abrechnung gemeinsam prüfen können.',
	'Billing and payment\nPrice in CHF, surcharges and expenses: {{terms.price}}. Payment method and due date: {{terms.payment}}. Additional charges require your prior agreement. Please report any discrepancies so we can review the bill together.',
];
export const visits: Clause = [
	'Einsatzplanung\nOrt, Zeitfenster und Häufigkeit: {{terms.schedule}}. Bitte melden Sie Abwesenheiten und Änderungen möglichst früh. Bei einer Verschiebung informieren wir Sie und stimmen einen Ersatztermin ab. Falls niemand öffnet, folgen wir dem vereinbarten Vorgehen: {{terms.access}}.',
	'Visit arrangements\nLocation, time windows and frequency: {{terms.schedule}}. Please report absences and changes promptly. If we need to reschedule, we contact you to agree on another visit. If no one answers, we follow this procedure: {{terms.access}}.',
];
export const endCare: Clause = [
	'Änderung und Abschluss\nBeide Seiten können den Auftrag jederzeit beenden. Bitte teilen Sie den Entscheid direkt der Ansprechperson mit. Wir klären die sichere Übergabe mit Ihnen, geben anvertraute Gegenstände zurück und rechnen erbrachte Leistungen ab. Gesetzliche Ansprüche bleiben vorbehalten.',
	'Changes and completion\nEither party may end the engagement at any time. Please notify the contact person directly. We agree on a safe handover with you, return entrusted items and invoice services provided. Statutory rights remain unaffected.',
];
export const voluntary: Clause = [
	'Freiwilligkeit und Widerruf\nIch kann ablehnen oder meine Einwilligung jederzeit für die Zukunft ganz oder teilweise widerrufen. Kontakt: {{terms.contact}}. Meine Versorgung bleibt gewährleistet. Wir besprechen bei Bedarf andere Wege. Bereits rechtmässig erfolgte Schritte und gesetzliche Pflichten bleiben unberührt.',
	'Choice and withdrawal\nI can decline or withdraw all or part of my consent at any time for the future by contacting {{terms.contact}}. My care will continue. We will discuss alternatives if needed. Prior lawful actions and statutory duties remain unaffected.',
];
export const exchange: Clause = [
	'Mein Auftrag\nIch erlaube {{practice.name}} und den folgenden Personen oder Stellen, die bezeichneten Informationen miteinander auszutauschen: {{terms.recipients}}. Zweck und Anlass: {{terms.purpose}}. Der Austausch ist auf diese Angaben beschränkt: {{terms.data}}.',
	'My authorization\nI authorize {{practice.name}} and the following people or organizations to exchange the specified information: {{terms.recipients}}. Purpose and circumstances: {{terms.purpose}}. The exchange is limited to these details: {{terms.data}}.',
];
export const channels: Clause = [
	'Schutz der Angaben\nVor jeder Auskunft prüfen wir die Identität. Vereinbarter Übermittlungsweg: {{terms.channel}}. Die Erlaubnis umfasst weder einen freien Zugriff auf die Akte noch eine Vertretung bei Entscheidungen. Für weitere Zwecke fragen wir gesondert an.',
	'Safeguards\nWe verify identity before each disclosure. Agreed channel: {{terms.channel}}. This grants neither unrestricted record access nor authority to make decisions. We ask separately about any other use.',
];
export const loan: Clause[] = [
	[
		'Übergabe\nWir überlassen Ihnen leihweise folgende Gegenstände: {{terms.inventory}}. Datum, Zustand, Zubehör und bekannte Mängel: {{terms.handover}}. Beide Seiten bestätigen die Übergabe und die Einweisung in Gebrauch und Reinigung.',
		'Handover\nWe lend you the following items: {{terms.inventory}}. Date, condition, accessories and known defects: {{terms.handover}}. Both parties confirm delivery and instruction in use and cleaning.',
	],
	[
		'Nutzung und Unterhalt\nDie Gegenstände bleiben Eigentum der verleihenden Stelle. Verwenden Sie sie nur wie vereinbart und geben Sie sie nicht weiter. Bei einem Defekt stellen Sie die Nutzung ein und melden ihn wie auch einen Verlust sofort. Wir organisieren die Prüfung und vereinbaren bei Bedarf Ersatz.',
		'Use and maintenance\nThe lender retains ownership. Use the items only as agreed and do not pass them on. Stop using faulty items and immediately report defects or loss. We arrange inspection and agree on a replacement if needed.',
	],
	[
		'Rückgabe und Kosten\nRückgabetermin, Ort und Transport: {{terms.return}}. Die Ausleihe ist unentgeltlich. Vereinbarte Auslagen oder Kaution und deren Rückzahlung: {{terms.price}}. Wir protokollieren die Rückgabe gemeinsam. Normale Abnutzung wird nicht verrechnet. Bei Schäden prüfen wir Ursache und Verantwortung im Einzelfall.',
		'Return and costs\nReturn date, location and transport: {{terms.return}}. The loan is free. Agreed expenses or deposit and refund arrangements: {{terms.price}}. We record the return together. Normal wear is free of charge. We assess the cause of damage and responsibility individually.',
	],
	contact,
];
