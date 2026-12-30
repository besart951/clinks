export function escape(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

type Attributes = Record<string, string | number | null | undefined>;

function attributesOf(attributes: Attributes): string {
	return Object.entries(attributes)
		.filter(([, value]) => value !== null && value !== undefined && value !== '')
		.map(([key, value]) => ` ${key}="${escape(String(value))}"`)
		.join('');
}

/** An element holding other elements (already XML), or empty. */
export function tag(name: string, attributes: Attributes = {}, children: string[] | string | null = null): string {
	const body = Array.isArray(children) ? children.join('') : (children ?? '');
	return body
		? `<invoice:${name}${attributesOf(attributes)}>${body}</invoice:${name}>`
		: `<invoice:${name}${attributesOf(attributes)}/>`;
}

/** An element holding text, escaped. */
export function text(name: string, value: string, attributes: Attributes = {}): string {
	return `<invoice:${name}${attributesOf(attributes)}>${escape(value)}</invoice:${name}>`;
}
