import type { TenantId } from '@clinks/domain/ids';

function iso(value: Date | string): string {
	return value instanceof Date ? value.toISOString() : String(value);
}

export function isoOrNull(value: Date | string | null | undefined): string | null {
	return value ? iso(value) : null;
}

export function tenantMeta<Key extends string>(row: {
	id: string;
	tenantId: string;
	revision: number;
	createdAt: Date | string;
	updatedAt: Date | string;
}) {
	return {
		id: row.id as Key,
		tenantId: row.tenantId as TenantId,
		revision: row.revision,
		createdAt: iso(row.createdAt),
		updatedAt: iso(row.updatedAt),
	};
}
