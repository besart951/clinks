import type { Permission } from './modules.ts';

/** How a value appears to the signed-in person: editable, as plain text, or not at all. */
export type FieldMode = 'edit' | 'readonly' | 'hidden';

/** Why a visible value cannot be changed: no right to, the person's own value, or the workspace's last administrator. */
export type ReadonlyReason = 'right' | 'self' | 'last_admin';

export interface FieldAccess {
	mode: FieldMode;
	reason: ReadonlyReason | null;
}

/** What `fieldMode` asks of the session. */
export interface PermissionCheck {
	can: (permission: Permission) => boolean;
}

export interface FieldModeOptions {
	/** The value belongs to the signed-in person (their own role, target time, …). */
	own?: boolean;
	/**
	 * Who sees the value without the right to change it: everyone (`all`, the default), only the person it belongs
	 * to (`own`), or no one (`none`).
	 */
	view?: 'all' | 'own' | 'none';
	/**
	 * The person may not change this value of their own even with the right: an administrator lowering their own
	 * role or setting their own target time would act on themselves.
	 */
	selfProtected?: boolean;
	/** The value is the last administrator's role: changing it would leave the workspace without one. */
	lastAdmin?: boolean;
}

/**
 * The one place that turns a permission into how a value is shown. The API checks the same permission again on
 * every write; this only decides what the screen offers.
 */
export function fieldAccess(
	session: PermissionCheck,
	permission: Permission,
	{ own = false, view = 'all', selfProtected = false, lastAdmin = false }: FieldModeOptions = {},
): FieldAccess {
	const allowed = session.can(permission);
	if (!allowed && !(view === 'all' || (view === 'own' && own))) return { mode: 'hidden', reason: null };
	if (!allowed) return { mode: 'readonly', reason: 'right' };
	if (own && selfProtected) return { mode: 'readonly', reason: 'self' };
	if (lastAdmin) return { mode: 'readonly', reason: 'last_admin' };
	return { mode: 'edit', reason: null };
}

export function fieldMode(session: PermissionCheck, permission: Permission, options?: FieldModeOptions): FieldMode {
	return fieldAccess(session, permission, options).mode;
}
