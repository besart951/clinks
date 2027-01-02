/** Generate one immutable Dart model per feature, using only the supported OpenAPI shapes. */
export function writeModels(paths, emit) {
	const response = (path, method) => paths[path][method].responses['200'].content['application/json'].schema;
	const models = {
		TeamMessage: response('/team/messages', 'get').items,
		SessionTokens: response('/auth/refresh', 'post'),
		TenantSummary: response('/me', 'get').properties.tenants.items,
	};
	const modelFiles = {
		TeamMessage: 'chat/team_message',
		SessionTokens: 'session/tokens',
		TenantSummary: 'session/tenant',
	};
	for (const [name, schema] of Object.entries(models)) {
		const fields = Object.entries(schema.properties)
			.filter(
				([key]) =>
					name !== 'TenantSummary' || ['id', 'name', 'industry', 'enabledModules', 'featureFlags'].includes(key),
			)
			.map(([key, prop]) => {
				const optional = !schema.required.includes(key) || (Array.isArray(prop.type) && prop.type.includes('null'));
				const kind = Array.isArray(prop.type) ? prop.type.find((type) => type !== 'null') : prop.type;
				const type = { string: 'String', boolean: 'bool', array: 'List<String>' }[kind];
				if (!type || (kind === 'array' && prop.items.type !== 'string')) throw Error('Unsupported property ' + key);
				const defaultEmptyArray = name === 'TenantSummary' && key === 'featureFlags';
				return {
					key,
					type: type + (optional ? '?' : ''),
					value:
						kind === 'array'
							? defaultEmptyArray
								? `List<String>.unmodifiable((json['${key}'] as List? ?? const []).cast<String>())`
								: `List<String>.unmodifiable(json['${key}'] as List)`
							: `json['${key}'] as ${type}${optional ? '?' : ''}`,
				};
			});
		const output =
			'// Generated from packages/contracts/openapi.json. Run node tool/generate.mjs.\n' +
			`class ${name} {\n` +
			fields.map((f) => `  final ${f.type} ${f.key};\n`).join('') +
			`  ${name}.fromJson(Map<String, dynamic> json)\n      : ` +
			fields.map((f) => `${f.key} = ${f.value}`).join(',\n        ') +
			';\n}\n\n';
		emit('domain/' + modelFiles[name] + '.g.dart', output.trimEnd() + '\n');
	}
}
