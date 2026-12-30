import { type ContractDocumentNode, type ContractDocument } from './model.ts';

export const contractTerms = [
	'booking.cancellationHours',
	'care.startDate',
	'care.referencePerson',
	'care.patientContribution',
	'pricing.hourlyRate',
	'physio.referringDoctor',
	'employee.workload',
	'terms.contact',
	'terms.duration',
	'terms.price',
	'terms.payment',
	'terms.schedule',
	'terms.access',
	'terms.services',
	'terms.emergency',
	'terms.minimum',
	'terms.inventory',
	'terms.handover',
	'terms.return',
	'terms.recipients',
	'terms.purpose',
	'terms.data',
	'terms.channel',
	'terms.representative',
	'terms.plan',
	'terms.limit',
	'terms.coverage',
	'terms.termination',
	'terms.retention',
	'terms.transfer',
] as const;
export type ContractTerm = (typeof contractTerms)[number];
export type ContractTerms = Partial<Record<ContractTerm, string>>;
export const contractPlaceholders = [
	'practice.name',
	'practice.address',
	'practice.phone',
	'practice.uid',
	'practice.email',
	'party.firstName',
	'party.lastName',
	'party.salutation',
	'party.birthDate',
	'party.email',
	'party.phone',
	'party.address',
	'party.ahv',
	'party.insurer',
	'issuer.name',
	'issue.date',
	...contractTerms,
] as const;
export type ContractPlaceholderContext = Partial<Record<(typeof contractPlaceholders)[number], string>>;
export function requiredContractTerms(document?: ContractDocument | null): ContractTerm[] {
	const keys = new Set<ContractTerm>();
	function collect(node: ContractDocumentNode) {
		if (node.type === 'placeholder') {
			const term = contractTerms.find((key) => key === node.attrs?.key);
			if (term) keys.add(term);
		}
		for (const child of node.content ?? []) collect(child);
	}
	if (document) collect(linkContractPlaceholders(document));
	return [...keys];
}
export function completeContractTerms(document: ContractDocument | null | undefined, values: ContractTerms = {}) {
	const keys = requiredContractTerms(document);
	return (
		keys.length === Object.keys(values).length &&
		keys.every((key) => {
			const value = values[key]?.trim();
			if (key === 'booking.cancellationHours')
				return !!value && /^(0|[1-9][0-9]{0,2})$/u.test(value) && Number(value) <= 168;
			if (key === 'pricing.hourlyRate') return !!value && /^[0-9]{1,6}([.,][0-9]{1,2})?$/u.test(value);
			return !!value && !value.includes('{{') && value.length <= 1000;
		})
	);
}
function placeholderValue(key: string, context: ContractPlaceholderContext): string | undefined {
	const supported = contractPlaceholders.find((value) => value === key);
	return supported ? (context[supported] ?? '') : undefined;
}
/** Replace only visible text and explicit placeholder nodes; never interpolate attributes, marks, or field identifiers. */
export function resolveContractPlaceholders(
	document: ContractDocument,
	context: ContractPlaceholderContext,
): ContractDocument {
	function resolve(node: ContractDocumentNode): ContractDocumentNode {
		if (node.type === 'placeholder' && typeof node.attrs?.key === 'string')
			return {
				type: 'text',
				text: placeholderValue(node.attrs.key, context) ?? '',
				...(node.marks ? { marks: node.marks } : {}),
			};
		if (node.type === 'text' && node.text !== undefined)
			return {
				...node,
				text: node.text.replace(
					/\{\{\s*([\w.]+)\s*\}\}/gu,
					(match, key: string) => placeholderValue(key, context) ?? match,
				),
			};
		return node.content
			? { ...node, content: node.content.map(resolve).filter((child) => child.type !== 'text' || child.text) }
			: node;
	}
	return { ...document, content: document.content?.map(resolve) };
}
/**
 * Turns `{{key}}` written in text (typed, imported from Word, starter texts) into placeholder nodes, so the editor
 * shows a named chip instead of code. Unknown keys stay text; marks carry over to the chip.
 */
export function linkContractPlaceholders<T extends ContractDocumentNode>(node: T): T {
	if (!node.content) return node;
	const content = node.content.flatMap((child): ContractDocumentNode[] => {
		if (child.type !== 'text' || !child.text?.includes('{{')) return [linkContractPlaceholders(child)];
		const parts: ContractDocumentNode[] = [];
		let rest = 0;
		const marks = child.marks ? { marks: child.marks } : {};
		for (const match of child.text.matchAll(/\{\{\s*([\w.]+)\s*\}\}/gu)) {
			const key = contractPlaceholders.find((value) => value === match[1]);
			if (!key) continue;
			if (match.index > rest) parts.push({ ...child, text: child.text.slice(rest, match.index) });
			parts.push({ type: 'placeholder', attrs: { key }, ...marks });
			rest = match.index + match[0].length;
		}
		if (rest === 0) return [child];
		if (rest < child.text.length) parts.push({ ...child, text: child.text.slice(rest) });
		return parts;
	});
	return { ...node, content };
}
export const contractTextDocument = (body: string): ContractDocument =>
	linkContractPlaceholders({
		type: 'doc',
		content: body
			.split(/\r?\n/u)
			.map((text) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })),
	});
