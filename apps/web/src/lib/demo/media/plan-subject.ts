import { publicationIndex } from './publication-index.ts';
import { viewerText } from '@clinks/contracts/media-editorial';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { TableReader } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { activeRecipient } from './plan-recipient.ts';
import { mockProfile } from './viewer-invitations.ts';
import { deliveryAddress } from './patient-identity.ts';
import { planStore, type PlanSource } from './plan-store.ts';
import { library } from './plan-library.ts';

export function planSubject(db: TableReader, ctx: RequestContext, source: PlanSource, scope: MediaScope, id: string) {
	const { tenantId } = allowedCaller(ctx, mediaPermission(scope, 'assign'));
	if (!ctx.booked(scope) || !ctx.can(scope === 'physio' ? 'physio.read' : 'spitex.read'))
		throw mockError(ctx, 'forbidden', 'error.forbidden');
	const area = { tenantId, scope },
		store = planStore(source, area);
	if (!activeRecipient(db, tenantId, scope, id)) throw mockError(ctx, 'forbidden', 'error.forbidden');
	let addresses: string[], verified: boolean;
	if (scope === 'physio') {
		addresses = [
			...new Set(
				db
					.table('partyContactPoints')
					.filter((p) => p.tenantId === tenantId && p.partyId === id && p.channel === 'email')
					.map((p) => p.value.trim().toLowerCase()),
			),
		];
		verified = addresses.some(
			(email) => mockProfile(source.records, area, email)?.partyId === id && deliveryAddress(db, tenantId, id, email),
		);
	} else {
		addresses = db
			.table('users')
			.filter((u) => u.id === id)
			.map((u) => u.email);
		verified = true;
	}
	const modes =
		db.table('mediaSettings').find((s) => s.tenantId === tenantId && s.scope === scope)?.settings ??
		emptyLibrarySettings();
	const versions = publicationIndex(library(db, area));
	const options = versions.current
		.filter((p) => p.draft.personalEligible)
		.map((p) => ({
			id: p.id,
			kind: p.kind,
			cover: p.draft.cover,
			title: p.draft.title,
			translations: viewerText(p.draft.translations),
		}));
	return {
		area,
		store,
		versions,
		enabled: modes.personalAssignments,
		verified,
		addresses,
		options: modes.personalAssignments ? options : [],
		today: store.today(db),
		minDays: modes.minDays,
		maxDays: modes.maxDays,
		defaultDays: modes.defaultDays,
	};
}
