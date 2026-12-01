import {
	contractTextDocument,
	type ContractScope,
	type ContractFieldDefinition,
	type ContractSignerRole,
} from './contracts.ts';
const drafts = [
	[
		'physio-treatment',
		'physio',
		'Behandlungsvertrag',
		'Treatment agreement',
		'Behandlungsziel und vereinbarte Leistungen:',
		'Treatment goals and agreed services:',
	],
	[
		'physio-privacy',
		'physio',
		'Einwilligung zur Datenbearbeitung',
		'Consent to data processing',
		'Zweck, Datenkategorien, Empfänger und Widerruf:',
		'Purpose, categories of data, recipients and withdrawal:',
	],
	[
		'spitex-care',
		'spitex',
		'Pflegevertrag',
		'Care agreement',
		'Geplante Einsätze, Leistungen und Ansprechperson:',
		'Planned visits, services and contact person:',
	],
	[
		'spitex-mandate',
		'spitex',
		'Vollmacht',
		'Power of attorney',
		'Bevollmächtigte Person, Umfang und Gültigkeitsdauer:',
		'Authorised person, scope and duration:',
	],
	[
		'hr-nda',
		'hr',
		'Vertraulichkeitsvereinbarung',
		'Confidentiality agreement',
		'Vertrauliche Informationen, Zweck und Dauer:',
		'Confidential information, purpose and duration:',
	],
	[
		'general-order',
		'general',
		'Auftragsbestätigung',
		'Order confirmation',
		'Auftragsgegenstand, Preis und Termine:',
		'Scope of work, price and dates:',
	],
] as const satisfies readonly (readonly [string, ContractScope, string, string, string, string])[];
export const contractStarterTemplates = drafts.flatMap(([key, scope, de, en, deBody, enBody]) =>
	(['de-CH', 'en-US'] as const).map((locale) => {
		const german = locale === 'de-CH';
		const title = german ? de : en;
		const signerRoles: ContractSignerRole[] = [
			{ key: 'recipient', label: german ? 'Empfänger:in' : 'Recipient', kind: 'external', order: 1, required: true },
		];
		const fields: ContractFieldDefinition[] = [
			{
				id: 'signature',
				type: 'signature',
				roleKey: 'recipient',
				label: german ? 'Unterschrift' : 'Signature',
				required: true,
			},
			{ id: 'place', type: 'place', roleKey: 'recipient', label: german ? 'Ort' : 'Place', required: true },
		];
		return {
			key,
			scope,
			title,
			locale,
			signerRoles,
			fields,
			documentJson: contractTextDocument(
				[title, '{{practice.name}}', '{{party.firstName}} {{party.lastName}}', german ? deBody : enBody].join('\n'),
			),
		};
	}),
);
