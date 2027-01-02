/** Tenant feature flag for the focused Spitex workspace (only calendar, clients, team/roles, and settings). */
export const spitexFocusedFlag = 'spitex_focused';

export const focusedNavPaths = new Set(['/calendar', '/time', '/spitex/clients', '/settings/team', '/settings']);
export const focusedSettingsPaths = new Set(['/settings/profile', '/settings', '/settings/team', '/settings/roles']);

export function isSpitexFocused(
	session: { tenant?: { featureFlags: readonly string[] } | null } | null | undefined,
): boolean {
	return Boolean(session?.tenant?.featureFlags.includes(spitexFocusedFlag));
}
