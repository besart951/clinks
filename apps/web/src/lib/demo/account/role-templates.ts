import { newId, type TenantId } from '@clinks/domain/ids';
import type { Permission } from '@clinks/domain/modules';
import { templatesFor } from '@clinks/domain/products';
import type { Role, Tenant } from '@clinks/domain/tenancy';
import type { TableReader } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';

export function roleTemplates(db: TableReader) {
	/** Adds the role templates of the workspace's booked products that it does not have yet, like the API. */
	function addTemplates(tenant: Tenant) {
		const roles = db.table('roles').filter((row) => row.tenantId === tenant.id);
		for (const template of templatesFor(tenant.enabledModules)) {
			const name = template.name[tenant.locale === 'en-US' ? 'en-US' : 'de-CH'];
			if (roles.some((role) => role.template === template.key || role.name === name)) continue;
			insertRole(tenant.id, name, 'custom', template.permissions, template.key);
		}
	}

	function insertRole(
		tenantId: TenantId,
		name: string,
		kind: Role['kind'],
		permissions: readonly Permission[],
		template: string | null = null,
	): Role {
		const role = stamp<Role>({ id: newId(), tenantId, name, kind, permissions: [...permissions], template });
		db.table('roles').push(role);
		return role;
	}

	return { insertRole, addTemplates };
}
export type RoleTemplates = ReturnType<typeof roleTemplates>;
