import type { AuditEntry } from '@clinks/domain/activity';

const knownActions = new Set([
	'created',
	'updated',
	'deleted',
	'restored',
	'revoked',
	'accepted',
	'plan_changed',
	'cancelled',
	'resumed',
	'payment_method_changed',
	'storage_changed',
	'role_changed',
	'deactivated',
	'reactivated',
	'signed_out',
	'reset',
	'sent',
	'reminder_sent',
	'link_opened',
	'payment_booked',
	'merged',
	'opened',
	'two_factor_required',
	'two_factor_optional',
]);

/** Translation key for an audit action such as `invoice.created`. */
export function auditKey(entry: Pick<AuditEntry, 'action'>): string {
	if (entry.action === 'media.viewer.invited') return 'ui.ws.audit.media_viewer_invited';
	if (entry.action === 'media.settings.updated') return 'ui.ws.audit.media_settings';
	if (
		[
			'spitex.reserve.save',
			'spitex.reserve.confirm',
			'spitex.reserve.decline',
			'spitex.reserve.claim',
			'spitex.windows.updated',
		].includes(entry.action)
	)
		return 'ui.ws.audit.' + entry.action;
	const [kind, verb] = entry.action.split('.');
	return knownActions.has(verb) ? `ui.ws.audit.${kind}.${verb}` : 'ui.ws.audit.generic';
}

/** Where the audit target can be opened, if it still has a page. */
export function auditPath(entry: Pick<AuditEntry, 'target' | 'action'>): string | null {
	if (entry.action.endsWith('.deleted')) return null;
	const { kind, id } = entry.target;
	switch (kind) {
		// A role, facet or relationship names its own row, not the party: nothing to open.
		case 'party':
			return `/contacts/${id}`;
		case 'invoice':
			return `/finance/invoices/${id}`;
		case 'task':
			return `/planner/${id}`;
		case 'campaign':
			return `/mail/campaigns/${id}`;
		case 'appointment':
			return `/calendar?appointment=${id}`;
		default:
			return null;
	}
}
