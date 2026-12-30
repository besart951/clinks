export class CamtError extends Error {
	readonly reason: 'not_xml' | 'not_camt' | 'incomplete';
	constructor(reason: 'not_xml' | 'not_camt' | 'incomplete') {
		super(`camt: ${reason}`);
		this.name = 'CamtError';
		this.reason = reason;
	}
}

/* A small XML reader for bank files: elements, attributes, text and CDATA. Document type declarations are refused,
 * so entity tricks cannot expand; namespaces are dropped from names. */

export interface XmlNode {
	name: string;
	attributes: Record<string, string>;
	children: XmlNode[];
	text: string;
}

export const emptyNode: XmlNode = { name: '', attributes: {}, children: [], text: '' };

export function child(node: XmlNode, ...path: string[]): XmlNode | null {
	let current: XmlNode | null = node;
	for (const name of path) current = current?.children.find((candidate) => candidate.name === name) ?? null;
	return current;
}

export function children(node: XmlNode, name: string) {
	return node.children.filter((candidate) => candidate.name === name);
}

export function text(node: XmlNode, ...path: string[]) {
	return child(node, ...path)?.text.trim() ?? '';
}

const entities: Record<string, string> = Object.assign(Object.create(null), {
	lt: '<',
	gt: '>',
	amp: '&',
	quot: '"',
	apos: "'",
});

function fromCodePoint(codePoint: number): string {
	if (
		!Number.isInteger(codePoint) ||
		codePoint < 0 ||
		codePoint > 0x10ffff ||
		(codePoint >= 0xd800 && codePoint <= 0xdfff)
	)
		throw new CamtError('not_xml');
	return String.fromCodePoint(codePoint);
}

function decode(value: string) {
	return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
		if (code.startsWith('#x') || code.startsWith('#X')) return fromCodePoint(parseInt(code.slice(2), 16));
		if (code.startsWith('#')) return fromCodePoint(Number(code.slice(1)));
		return Object.hasOwn(entities, code) ? entities[code] : match;
	});
}

function localName(name: string) {
	return name.slice(name.indexOf(':') + 1);
}

export function parseXml(xml: string): XmlNode {
	const stack: XmlNode[] = [{ ...emptyNode, children: [] }];
	let position = 0;
	const fail = () => {
		throw new CamtError('not_xml');
	};
	while (position < xml.length) {
		const open = xml.indexOf('<', position);
		const textEnd = open === -1 ? xml.length : open;
		if (textEnd > position) stack.at(-1)!.text += decode(xml.slice(position, textEnd));
		if (open === -1) break;
		if (xml.startsWith('<?', open)) {
			position = xml.indexOf('?>', open) + 2;
			if (position < 2) fail();
		} else if (xml.startsWith('<!--', open)) {
			position = xml.indexOf('-->', open) + 3;
			if (position < 3) fail();
		} else if (xml.startsWith('<![CDATA[', open)) {
			const end = xml.indexOf(']]>', open);
			if (end === -1) fail();
			stack.at(-1)!.text += xml.slice(open + 9, end);
			position = end + 3;
		} else if (xml.startsWith('<!', open)) {
			fail();
		} else if (xml.startsWith('</', open)) {
			const end = xml.indexOf('>', open);
			if (end === -1) fail();
			const name = localName(xml.slice(open + 2, end).trim());
			const node = stack.pop()!;
			if (node.name !== name || stack.length === 0) fail();
			position = end + 1;
		} else {
			const end = xml.indexOf('>', open);
			if (end === -1) fail();
			let body = xml.slice(open + 1, end);
			const selfClosing = body.endsWith('/');
			if (selfClosing) body = body.slice(0, -1);
			const match = /^([^\s/>]+)/.exec(body);
			if (!match) fail();
			const attributes: Record<string, string> = {};
			for (const attribute of body.slice(match![1].length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g))
				attributes[localName(attribute[1])] = decode(attribute[3] ?? attribute[4] ?? '');
			const node: XmlNode = { name: localName(match![1]), attributes, children: [], text: '' };
			stack.at(-1)!.children.push(node);
			if (!selfClosing) stack.push(node);
			position = end + 1;
		}
	}
	if (stack.length !== 1 || stack[0].children.length !== 1) fail();
	return stack[0].children[0];
}
