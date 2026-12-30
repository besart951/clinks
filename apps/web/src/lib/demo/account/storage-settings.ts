import { newId, type TenantId } from '@clinks/domain/ids';
import { stamp, type TableTransaction } from '../../data/database.ts';
import { storageView } from '../../data/account/reads.ts';
import { validationError } from '../../data/repository.ts';
import type { Caller, StorageOperations } from '../../data/account.ts';
import { storageSettingsSchema } from '@clinks/contracts/forms/documents';
import {
	dataLocation,
	needsLocationConsent,
	type StorageCheck,
	type StorageSettings,
	type StorageSettingsInput,
	type StorageSettingsView,
} from '@clinks/domain/storage';

export function demoStorage({
	db,
	authorize,
	localize,
	changed,
}: {
	db: TableTransaction;
	authorize(): TenantId;
	localize: Caller['localize'];
	changed(tenantId: TenantId, name: string): void;
}): StorageOperations {
	function storageRow(tenantId: TenantId) {
		return db.table('storageSettings').find((row) => row.tenantId === tenantId);
	}
	return {
		/** The tenant's own bucket, or null while documents stay in CLinks storage. The secret never comes back. */
		storageSettings(): Promise<StorageSettingsView | null> {
			return db.request(() => {
				const row = storageRow(authorize());
				return row ? storageView(row) : null;
			});
		},

		saveStorageSettings(input: StorageSettingsInput): Promise<StorageSettingsView | null> {
			return db.request(() => {
				const tenantId = authorize();
				const tenant = db.table('tenants').find((row) => row.id === tenantId)!;
				const current = storageRow(tenantId);
				const others = db.table('storageSettings').filter((row) => row.tenantId !== tenantId);
				if (input.provider === 'clinks') {
					db.replace('storageSettings', others);
					changed(tenantId, tenant.name);
					return null;
				}
				// A stored secret belongs to one access key on one provider; anything else needs the secret again.
				const keepsSecret =
					current !== undefined &&
					current.provider === input.provider &&
					current.accessKeyId === input.accessKeyId.trim();
				const consent = needsLocationConsent(dataLocation(input.provider, input.endpoint), tenant.enabledModules);
				const error = validationError(
					storageSettingsSchema({ requireSecret: !keepsSecret, requireAcknowledgement: consent }),
					input,
					(key) => localize(key),
				);
				if (error) throw error;
				const now = new Date().toISOString();
				const fields = {
					provider: input.provider,
					endpoint: input.endpoint.trim().replace(/\/$/, ''),
					region: input.region.trim(),
					bucket: input.bucket.trim(),
					accessKeyId: input.accessKeyId.trim(),
					secretAccessKey: input.secretAccessKey || current!.secretAccessKey,
					pathStyle: input.pathStyle,
					locationAcknowledgedAt: consent ? (current?.locationAcknowledgedAt ?? now) : null,
					lastCheck: null,
				};
				const next: StorageSettings = current
					? { ...current, ...fields, revision: current.revision + 1, updatedAt: now }
					: stamp<StorageSettings>({ id: newId(), tenantId, ...fields });
				db.replace('storageSettings', [...others, next]);
				changed(tenantId, tenant.name);
				return storageView(next);
			}, ['storageSettings', 'audit']);
		},

		/**
		 * Checks that the stored bucket answers. The mock cannot reach a bucket, so it only checks that the settings
		 * are complete; the real API will put, read and delete a probe object.
		 */
		testStorageConnection(): Promise<StorageCheck> {
			return db.request(() => {
				const tenantId = authorize();
				const current = storageRow(tenantId);
				const check: StorageCheck = { at: new Date().toISOString(), ok: true };
				if (!current) return check;
				const next = { ...current, lastCheck: check, revision: current.revision + 1, updatedAt: check.at };
				db.replace(
					'storageSettings',
					db.table('storageSettings').map((row) => (row.id === current.id ? next : row)),
				);
				return check;
			}, ['storageSettings']);
		},
	};
}
