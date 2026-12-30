import { createRequire } from 'node:module';
import ts from 'typescript';

const webRequire = createRequire(new URL('../../apps/web/package.json', import.meta.url));

// Top-level expressions (including event handlers) sit inside Svelte nodes.
// Reparse just those ranges as TypeScript so the same import and I/O rules
// run on markup and script blocks. Text, CSS and comments stay out.
function templateCode(source, fragment) {
	const expressions = [];
	function visit(node) {
		if (!node || typeof node !== 'object') return;
		if (node.type === 'VariableDeclaration') {
			expressions.push(source.slice(node.start, node.end) + ';');
			return;
		}
		if (node.type?.endsWith('Expression') || node.type === 'Identifier' || node.type === 'TemplateLiteral') {
			expressions.push('(' + source.slice(node.start, node.end) + ');');
			return;
		}
		for (const [key, child] of Object.entries(node)) {
			if (key !== 'loc' && key !== 'metadata') visit(child);
		}
	}
	visit(fragment);
	return expressions.join('\n');
}

/** The same script nodes feed dependency analysis and component metrics. */
export function sourceScripts(source, file, { template = false } = {}) {
	function parseScript(text) {
		return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	}
	if (!file.endsWith('.svelte')) return [parseScript(source)];
	const { parse } = webRequire('svelte/compiler');
	const { module, instance, fragment } = parse(source, { modern: true, filename: file });
	const scripts = [module, instance]
		.filter(Boolean)
		.map(({ content }) => parseScript(source.slice(content.start, content.end)));
	if (template) scripts.push(parseScript(templateCode(source, fragment)));
	return scripts;
}
