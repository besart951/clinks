import { publicationIndex } from './publication-index.ts';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { TableReader } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { activeRecipient } from './plan-recipient.ts';
import { activePatient } from './patient-identity.ts';
import { planStore, type PlanSource } from './plan-store.ts';
import { library } from './plan-library.ts';

export function playlistUpdates(
	db: TableReader,
	ctx: RequestContext,
	source: PlanSource,
	playlistId: string,
	cursor?: string,
) {
	const { tenantId } = allowedCaller(ctx, 'physio.media.assign');
	const area = { tenantId, scope: 'physio' as const };
	if (!ctx.can('physio.read') || !ctx.booked('physio')) throw mockError(ctx, 'forbidden', 'error.forbidden');
	const lib = library(db, area);
	const index = publicationIndex(lib);
	const current = index.current.find((v) => v.kind === 'playlist' && v.ownerId === playlistId)?.id;
	const store = planStore(source, area),
		today = store.today(db);
	if (!current) return { items: [] };
	const rows = store
		.load()
		.plans.filter(
			(p) => !p.revoked && p.through >= today && activePatient(db, tenantId, p.recipient) && (!cursor || p.id > cursor),
		)
		.toSorted((a, b) => a.id.localeCompare(b.id))
		.flatMap((p) =>
			p.targets
				.filter((t) => t.kind === 'playlist' && t.id !== current && index.get(t.kind, t.id)?.ownerId === playlistId)
				.map((t) => ({
					planId: p.id,
					recipientId: p.recipient,
					title: t.title,
					revision: p.revision,
					through: p.through,
					previous: t.id,
				})),
		);
	return { items: rows.slice(0, 50), cursor: rows.length > 50 ? rows[49]?.planId : undefined };
}
export function affectedMockPlans(
	source: PlanSource,
	db: TableReader,
	ctx: RequestContext,
	scope: MediaScope,
	kind: 'video' | 'playlist',
	id: string,
) {
	const { tenantId } = allowedCaller(ctx, mediaPermission(scope, 'publish')),
		area = { tenantId, scope },
		lib = library(db, area),
		store = planStore(source, area),
		today = store.today(db);
	const versions = new Set(lib?.published.filter((p) => p.kind === kind && p.ownerId === id).map((p) => p.id));
	const plans = store
		.load()
		.plans.filter(
			(p) =>
				!p.revoked &&
				p.through >= today &&
				(p.targets.some((t) => versions.has(t.id)) || p.clips.some((c) => versions.has(c.versionId))),
		);
	const links =
		ctx.can(mediaPermission(scope, 'assign')) && ctx.can(scope === 'physio' ? 'physio.read' : 'spitex.read')
			? plans
					.filter((p) => activeRecipient(db, tenantId, scope, p.recipient))
					.toSorted((a, b) => a.through.localeCompare(b.through) || a.id.localeCompare(b.id))
					.slice(0, 100)
					.map((p) => ({ planId: p.id, recipientId: p.recipient, through: p.through }))
			: [];
	return { count: plans.length, links };
}
