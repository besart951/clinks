import { permissions, requiredModule } from '../../../packages/domain/src/access/modules.ts';
import { roleGrants } from '../../../packages/domain/src/tenancy/permissions.ts';

/** Compile the same role implications and module dependencies used by the API.
 * Mobile stores only the effective module list in its existing offline lease.
 */
export function renderAccessRules() {
	const rules = permissions.map((right) => {
		const module = requiredModule(right);
		const grants = permissions.filter((granted) => roleGrants({ kind: 'custom', permissions: [granted] }, right));
		return `  '${right}': (module: ${module ? `'${module}'` : 'null'}, grants: {${grants.map((value) => `'${value}'`).join(', ')}}),`;
	});
	return `// Generated from @clinks/domain/modules and @clinks/domain/permissions.
// Run node apps/mobile/tool/generate.mjs.
const permissionRules = <String, ({String? module, Set<String> grants})>{
${rules.join('\n')}
};
`;
}
