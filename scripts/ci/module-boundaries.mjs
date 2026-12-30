import { sourceScripts } from './source-scripts.mjs';
import { posix } from 'node:path';
import ts from 'typescript';

const screens = /^(?:routes\/|lib\/(?:components|features)\/)/;
const browserIo = new Set(['fetch', 'localStorage', 'sessionStorage', 'indexedDB']);
const globals = new Set(['window', 'globalThis', 'self']);

function resolveSpecifier(path, file, web) {
	if (web && /^[#$]lib\//.test(path)) return { local: posix.normalize(path.slice(1)) };
	if (!/^\.{1,2}\//.test(path)) return { external: path };
	const target = posix.join(posix.dirname(file), path);
	return target.startsWith('../') || target === '..' ? { external: path } : { local: target };
}

function violation(root, file, { local, external }, typeOnly) {
	if (root === 'packages/domain/src' && external) return 'external domain dependency ' + external;
	if (external && root) {
		const path = external.startsWith('.') ? posix.join(root, posix.dirname(file), external) : external;
		if (path.startsWith('packages/') && !path.startsWith(posix.dirname(root) + '/'))
			return 'use the public package exports of ' + external;
		if (root === 'packages/pdf/src' && path.startsWith('@clinks/'))
			return 'shared PDF primitives must not depend on business packages';
		if (
			/^packages\/(?:invoice|contract)-pdf\/src$/.test(root) &&
			/^@clinks\/(?:invoice|contract)-pdf(?:\/|$)/.test(path)
		)
			return 'share PDF primitives through @clinks/pdf';
		const app = /^(?:@clinks\/(api|collab|desktop|mobile|web)|apps\/([^/]+))(?:\/|$)/.exec(path);
		if (app && root !== 'apps/' + (app[1] ?? app[2]) + '/src') return 'application dependency ' + external;
	}
	if (root === 'apps/web/src') {
		if (external === 'qrcode' && !file.startsWith('lib/platform/')) return 'render QR images through the platform';
		if (local?.startsWith('lib/demo/') && !/^lib\/(?:composition|demo)\//.test(file))
			return 'only composition selects demo implementations';
		if (file.startsWith('lib/features/') && local?.startsWith('lib/components/'))
			return 'feature models cannot depend on Svelte components';
		if (file.startsWith('lib/data/') && /^lib\/(?:session|backend|sync|composition)\//.test(local))
			return 'repositories declare their own requirements';
		if (
			/^lib\/(?:data|demo)\//.test(file) &&
			/^lib\/platform\/(?:web(?:-storage|\.svelte)|file-cache)(?:\.ts)?$/.test(local)
		)
			return 'choose the browser storage adapter in composition';
		if (file.startsWith('lib/platform/') && /^lib\/(?:data|session|backend|sync|composition)\//.test(local))
			return 'platform interfaces remain independent of application services';
	}
	if (root === 'apps/api/src') {
		if (
			/^(?:services|routes|http)\//.test(file) &&
			(local?.startsWith('adapters/') ||
				(!typeOnly && /^@clinks\/(?:(?:invoice|contract)-)?pdf(?:\/|$)/.test(external)) ||
				/^(?:@aws-sdk\/|(?:stripe|nodemailer|jose|mailparser|imapflow|(?:node:)?(?:child_process|dns|fs))(?:\/|$))/.test(
					external,
				))
		)
			return 'inject a port instead of importing a provider';
		if (file.startsWith('services/ports/') && local && !local.startsWith('services/ports/'))
			return 'ports cannot depend on their consumers or implementations';
		if (
			(file.startsWith('routes/') || file.startsWith('http/')) &&
			(/^(?:@clinks\/db|kysely|pg)(?:\/|$)/.test(external) || (!typeOnly && local?.startsWith('services/')))
		)
			return 'routes must use injected operations';
		if (file.startsWith('services/') && /^(?:app\.ts|routes\/|http\/|runtime\/|composition\/)/.test(local))
			return 'services cannot depend on HTTP, runtime or composition';
	}
	if (
		root === 'apps/web/src' &&
		screens.test(file) &&
		/^lib\/(?:data\/(?:api-client|http|database|snapshot(?:-storage)?)\b|sync\/|backend\/|composition\/workspace\b|platform\/(?:web(?:-storage|\.svelte)|file-cache)\b)/.test(
			local,
		)
	)
		return 'screens use typed capabilities, not storage or transport adapters';
	if (
		root === 'apps/web/src' &&
		/^(?:lib\/(?:data|demo|sync|backend|session|features|state|composition)\/)/.test(file) &&
		external === 'svelte-sonner'
	)
		return 'report failures through the injected notification handler';
	if (
		root === 'apps/web/src' &&
		/^lib\/(?:data|session|sync|demo|platform|backend|composition)\//.test(file) &&
		(screens.test(local) || /^lib\/workspace(?:\.svelte|-context)/.test(local))
	)
		return 'adapters cannot depend on screens or the workspace';
}

function directBrowserIo(node) {
	if (ts.isIdentifier(node) && browserIo.has(node.text)) {
		const parent = node.parent;
		if (ts.isPropertyAccessExpression(parent) && parent.name === node) return globals.has(parent.expression.text);
		return !ts.isPropertyAssignment(parent) || parent.name !== node;
	}
	return (
		ts.isElementAccessExpression(node) &&
		globals.has(node.expression.text) &&
		ts.isStringLiteral(node.argumentExpression) &&
		browserIo.has(node.argumentExpression.text)
	);
}

/** Check static imports, re-exports, dynamic imports and import type queries, even in nested modules. */
export function inspectModule(source, file, root) {
	const imports = [];
	const problems = new Set();
	function add(specifier, typeOnly = false, lazy = false) {
		if (!specifier || !ts.isStringLiteralLike(specifier)) return;
		const entry = resolveSpecifier(specifier.text, file, root === 'apps/web/src');
		imports.push(entry);
		const issue = violation(root, file, entry, typeOnly);
		if (issue) problems.add(issue);
		if (!issue && root === 'apps/web/src' && !typeOnly && !lazy && entry.local?.startsWith('lib/demo/')) {
			if (!file.startsWith('lib/demo/')) problems.add('load the demo backend on demand');
			else if (/^lib\/demo\/media\/example-playlists(?:\.[tj]s)?$/.test(entry.local))
				problems.add('load example media only when requested');
		}
	}
	const screen = root === 'apps/web/src' && screens.test(file);
	const service = root === 'apps/api/src' && file.startsWith('services/');
	function visit(node) {
		if (ts.isImportDeclaration(node)) add(node.moduleSpecifier, node.importClause?.isTypeOnly);
		else if (ts.isExportDeclaration(node)) add(node.moduleSpecifier, node.isTypeOnly);
		else if (ts.isImportTypeNode(node)) add(node.argument.literal, true);
		else if (
			ts.isCallExpression(node) &&
			(node.expression.kind === ts.SyntaxKind.ImportKeyword ||
				(ts.isIdentifier(node.expression) && node.expression.text === 'require'))
		)
			add(node.arguments[0], false, node.expression.kind === ts.SyntaxKind.ImportKeyword);
		if (service && ts.isCallExpression(node)) {
			const call = node.expression;
			const name = ts.isIdentifier(call)
				? call.text
				: ts.isPropertyAccessExpression(call) &&
					  ts.isIdentifier(call.expression) &&
					  call.expression.text === 'globalThis'
					? call.name.text
					: null;
			if (name === 'fetch') problems.add('use a provider port for outbound requests');
			if (name === 'setInterval') problems.add('schedule recurring jobs in composition');
		}
		if (screen && directBrowserIo(node)) problems.add('use the repository or platform for browser I/O');
		if (
			ts.isTypeReferenceNode(node) &&
			!ts.isIndexedAccessTypeNode(node.parent) &&
			!(
				ts.isTypeReferenceNode(node.parent) &&
				node.parent.typeName.text === 'Pick' &&
				node.parent.typeArguments?.[0] === node
			)
		) {
			if (service && node.typeName.text === 'Services')
				problems.add('select only the capabilities used by this service');
			if (
				root === 'apps/web/src' &&
				file.startsWith('lib/features/') &&
				['Workspace', 'WorkspaceApi', 'WorkspaceCache'].includes(node.typeName.text)
			)
				problems.add('select only the capabilities used by this feature');
			if (
				root === 'apps/web/src' &&
				file.startsWith('lib/demo/') &&
				node.typeName.text === 'WorkspaceCache' &&
				file !== 'lib/demo/database.ts'
			)
				problems.add('select the cache operations used by this demo adapter');
		}
		ts.forEachChild(node, visit);
	}
	for (const script of sourceScripts(source, file, { template: true })) visit(script);
	return { imports, problems: [...problems] };
}

export function localFile(specifier, files) {
	const name = specifier.replace(/\.js$/, '.ts');
	return [specifier, name, name + '.ts', name + '/index.ts'].find((candidate) => files.has(candidate));
}
