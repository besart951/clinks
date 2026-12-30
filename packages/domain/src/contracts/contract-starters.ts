import {
	contractTextDocument,
	type ContractDocument,
	type ContractFieldDefinition,
	type ContractSignerRole,
	type ContractScope,
} from './contracts.ts';
import type { Draft } from './library/clauses.ts';
import { physio } from './library/physio.ts';
import { spitex } from './library/spitex.ts';
import { shared } from './library/shared.ts';
import { personnel } from './library/hr.ts';

const drafts: Draft[] = [
	...spitex,
	...shared('spitex'),
	...physio,
	...shared('physio'),
	...personnel,
	{
		key: 'general-order',
		scope: 'general',
		title: ['Auftragsbestätigung', 'Order confirmation'],
		sections: [
			[
				'Auftragsgegenstand, Preis und Termine:\n{{terms.services}} · {{terms.price}} · {{terms.schedule}}',
				'Scope of work, price and dates:\n{{terms.services}} · {{terms.price}} · {{terms.schedule}}',
			],
		],
	},
];

function buildDocument(draft: Draft, index: 0 | 1): ContractDocument {
	const heading = (text: string, level: number) => ({
		type: 'heading',
		attrs: { level },
		content: [{ type: 'text', text }],
	});
	const paragraphs = (text: string) => contractTextDocument(text).content ?? [];
	const introduction =
		index === 0
			? '{{practice.name}} · {{practice.address}}\nFür {{party.firstName}} {{party.lastName}} · Ausgestellt am {{issue.date}}'
			: '{{practice.name}} · {{practice.address}}\nFor {{party.firstName}} {{party.lastName}} · Issued on {{issue.date}}';
	return {
		type: 'doc',
		attrs: { showLogo: true, footer: true },
		content: [
			heading(draft.title[index], 1),
			...paragraphs(introduction),
			...draft.sections.flatMap((section, i) => {
				const [name, ...body] = section[index].split('\n');
				return [heading(i + 1 + '. ' + name, 2), ...paragraphs(body.join('\n'))];
			}),
		],
	};
}

const labels = {
	physio: ['Patient:in', 'Patient'],
	spitex: ['Klient:in', 'Client'],
	hr: ['Mitarbeiter:in', 'Employee'],
	general: ['Empfänger:in', 'Recipient'],
	finance: ['Empfänger:in', 'Recipient'],
} satisfies Record<ContractScope, [string, string]>;
export const contractStarterTemplates = drafts.flatMap((draft) =>
	(['de-CH', 'en-US'] as const).map((locale) => {
		const index = locale === 'de-CH' ? 0 : 1;
		const representative = draft.key.endsWith('-minor');
		const signerRoles: ContractSignerRole[] = [
			{
				key: representative ? 'representative' : 'recipient',
				kind: 'external',
				order: 1,
				required: true,
				label: representative ? ['Vertretung', 'Representative'][index] : labels[draft.scope][index],
			},
		];
		if (draft.bilateral)
			signerRoles.push({
				key: 'practice',
				kind: 'practice',
				order: 1,
				required: true,
				label: ['Organisation', 'Organization'][index],
			});
		const fields = signerRoles.flatMap(({ key }): ContractFieldDefinition[] => [
			{
				id: key !== 'practice' ? 'signature' : 'practiceSignature',
				type: 'signature',
				label: ['Unterschrift', 'Signature'][index],
				roleKey: key,
				required: true,
			},
			...(key !== 'practice'
				? [{ id: 'place', type: 'place' as const, label: ['Ort', 'Place'][index], roleKey: key, required: true }]
				: []),
		]);
		return {
			key: draft.key,
			scope: draft.scope,
			title: draft.title[index],
			locale,
			signerRoles,
			fields,
			documentJson: buildDocument(draft, index),
			recommended: !!draft.recommended,
			edition: 1,
		};
	}),
);

export function starterKey(starter: { key: string; locale: string }) {
	return starter.key + ':' + starter.locale;
}

/** Only selectable, authorized and not yet installed editions are offered. */
export function missingStarters(
	installed: ReadonlySet<string>,
	canWrite: (scope: ContractScope) => boolean,
	selection?: { locale: string; keys: readonly string[] },
) {
	const selected = selection && new Set(selection.keys);
	return contractStarterTemplates.filter(
		(starter) =>
			(!selection || (starter.locale === selection.locale && selected?.has(starter.key))) &&
			!installed.has(starterKey(starter)) &&
			canWrite(starter.scope),
	);
}
