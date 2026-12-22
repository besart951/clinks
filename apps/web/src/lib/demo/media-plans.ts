import { entryText, viewerText } from '@clinks/contracts/media-editorial';
import { exampleClip } from './media-examples.ts';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import { daysBetween } from '@clinks/domain/dates';
import { roleGrants } from '@clinks/domain/permissions';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { publicRoutes } from '@clinks/contracts/public-links';
import {
	changePlan,
	newPlan,
	type ChangePlan,
	type NewPlan,
	type PlanView,
	type PlanDesk,
} from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { browserStorage, StoragePreferences } from '../platform/web-storage.ts';
import { type RequestContext } from '../data/repository.ts';
import { allowedCaller, mockError } from './repository.ts';
import { roleFor } from '../data/account.ts';
import type { MediaAssignmentRepository } from '../data/media-assignments.ts';
import { issueMockViewerInvitation, mockProfile } from './media-viewer.ts';
import type { WorkspaceCache } from '../data/database.ts';

type StoredPlan = PlanView & { recipient: string };
type DemoPlans = { plans: StoredPlan[]; ops: Record<string, string> };
type Position = NonNullable<PlanView['position']>;
const prefs = () => new StoragePreferences(browserStorage());
const slot = (ctx: ViewerContext) => 'clinks.demo.personal-plans.' + ctx.tenantId + '.' + ctx.scope;
const load = (ctx: ViewerContext) => prefs().read<DemoPlans>(slot(ctx), { plans: [], ops: {} });
/**
 * The guest's playback positions, apart from the plans: the guest's tab writes them while the practice's tab changes
 * plans, and a tab may still read the other's older state. Kept together, a position would write back a revoked plan.
 */
const positionSlot = (ctx: ViewerContext) => slot(ctx) + '.positions';
const positions = (ctx: ViewerContext) => prefs().read<Record<string, Position>>(positionSlot(ctx), {});
function localDay(db: WorkspaceCache, ctx: ViewerContext) {
	const zone = db.table('tenants').find((t) => t.id === ctx.tenantId)?.timeZone ?? 'Europe/Zurich';
	return new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
		new Date(),
	);
}
function library(db: WorkspaceCache, ctx: ViewerContext) {
	return db.table('mediaEditorial').find((x) => x.tenantId === ctx.tenantId && x.scope === ctx.scope);
}
function clips(db: WorkspaceCache, ctx: ViewerContext, targets: PlanDesk['options']) {
	const lib = library(db, ctx);
	const out: PlanView['clips'] = [];
	for (const t of targets) {
		const pub = lib?.published.find((p) => p.id === t.id);
		if (!pub || !pub.draft.personalEligible || lib?.records.find((r) => r.id === pub.ownerId)?.blocked) continue;
		const items = t.kind === 'video' ? [{ mediaVersionId: t.id, pauseSeconds: 0, repetitions: 1 }] : pub.draft.entries;
		for (const i of items) {
			const v = lib?.published.find((x) => x.id === i.mediaVersionId);
			if (!v || !v.draft.personalEligible || lib?.records.find((r) => r.id === v.ownerId)?.blocked) continue;
			out.push({
				...exampleClip(v.draft.sourceVersionId),
				versionId: v.id,
				cover: v.draft.cover,
				...entryText(v.draft, i),
				playlistVersionId: t.kind === 'video' ? null : t.id,
				pauseSeconds: i.pauseSeconds,
				repetitions: i.repetitions,
			});
		}
	}
	return out;
}
export function mockPersonalPortal(db: WorkspaceCache, ctx: ViewerContext, recipient: string) {
	const today = localDay(db, ctx),
		saved = positions(ctx);
	return load(ctx)
		.plans.filter((p) => p.recipient === recipient && !p.revoked && p.startsOn <= today && today <= p.through)
		.map(({ recipient: _, ...p }) => ({ ...p, position: saved[p.id] ?? p.position, clips: clips(db, ctx, p.targets) }))
		.filter((p) => p.clips.length);
}
export function mockPlanPosition(
	db: WorkspaceCache,
	ctx: ViewerContext,
	recipient: string,
	id: string,
	position: Position,
) {
	if (!mockPersonalPortal(db, ctx, recipient).find((p) => p.id === id)?.clips[position.index]) return false;
	prefs().write(positionSlot(ctx), { ...positions(ctx), [id]: position });
	return true;
}
export function mockPlanDesk(db: WorkspaceCache, ctx: RequestContext): MediaAssignmentRepository {
	function subject(scope: MediaScope, id: string) {
		const { tenantId } = allowedCaller(ctx, mediaPermission(scope, 'assign'));
		if (!ctx.booked(scope) || !ctx.can(scope === 'physio' ? 'physio.read' : 'spitex.read'))
			throw mockError(ctx, 'forbidden', 'error.forbidden');
		const area = { tenantId, scope },
			data = load(area);
		let addresses: string[], verified: boolean;
		if (scope === 'physio') {
			if (
				!db.table('partyRoles').some((r) => r.tenantId === tenantId && r.partyId === id && r.role === 'patient') ||
				!db.table('parties').some((p) => p.id === id && !p.archived)
			)
				throw mockError(ctx, 'forbidden', 'error.forbidden');
			addresses = db
				.table('partyContactPoints')
				.filter((p) => p.partyId === id && p.channel === 'email')
				.map((p) => p.value.trim().toLowerCase());
			verified = addresses.some((email) => mockProfile(area, email)?.partyId === id);
		} else {
			const m = db
				.table('memberships')
				.find((m) => m.tenantId === tenantId && m.userId === id && m.status === 'active');
			if (!m || !roleGrants(roleFor(db, m.userId, m.tenantId), 'spitex.own.read'))
				throw mockError(ctx, 'forbidden', 'error.forbidden');
			addresses = db
				.table('users')
				.filter((u) => u.id === id)
				.map((u) => u.email);
			verified = true;
		}
		const modes =
			db.table('mediaSettings').find((s) => s.tenantId === tenantId && s.scope === scope)?.settings ??
			emptyLibrarySettings();
		const lib = library(db, area),
			options =
				lib?.published
					.filter((p) => p.draft.personalEligible && lib.records.some((r) => !r.blocked && r.currentVersionId === p.id))
					.map((p) => ({
						id: p.id,
						kind: p.kind,
						cover: p.draft.cover,
						title: p.draft.title,
						translations: viewerText(p.draft.translations),
					})) ?? [];
		return {
			area,
			data,
			enabled: modes.personalAssignments,
			verified,
			addresses,
			options,
			today: localDay(db, area),
			minDays: modes.minDays,
			maxDays: modes.maxDays,
			defaultDays: modes.defaultDays,
		};
	}
	function change(scope: MediaScope, recipient: string, id: string, input: NewPlan | ChangePlan) {
		const d = subject(scope, recipient),
			{ data } = d;
		const key = JSON.stringify([recipient, id, input]);
		const conflict = () => mockError(ctx, 'conflict', 'error.conflict');
		if (!d.verified) throw conflict();
		if (data.ops[input.operationId]) {
			if (data.ops[input.operationId] !== key) throw conflict();
			return;
		}
		function existing(id: string, revision: number) {
			const p = data.plans.find((p) => p.id === id && p.recipient === recipient);
			if (!p || p.revoked || p.revision !== revision) throw conflict();
			return p;
		}
		function duration(starts: string, through: string) {
			const days = daysBetween(starts, through) + 1;
			if (days < d.minDays || days > d.maxDays || through < d.today) throw conflict();
		}
		if ('targets' in input) {
			if (
				!newPlan.safeParse(input).success ||
				!d.enabled ||
				data.plans.some((p) => p.id === id) ||
				input.startsOn < d.today
			)
				throw conflict();
			duration(input.startsOn, input.through);
			const selected = input.targets.map((t) => {
				const found = d.options.find((o) => o.kind === t.kind && o.id === t.id);
				if (!found) throw conflict();
				return found;
			});
			if (input.replaces) {
				const old = existing(input.replaces.planId, input.replaces.revision);
				old.revoked = true;
				old.revision++;
			}
			data.plans.push({
				recipient,
				id,
				revision: 1,
				revoked: false,
				position: null,
				startsOn: input.startsOn,
				through: input.through,
				instruction: input.instruction,
				targets: selected,
				clips: clips(db, d.area, selected),
			});
		} else {
			const p = existing(id, input.revision);
			if (!changePlan.safeParse(input).success) throw conflict();
			if (input.action === 'updatePlaylist') {
				if (scope !== 'physio' || !d.enabled || p.through < d.today) throw conflict();
				const lib = library(db, d.area);
				const prior = lib?.published.find((v) => v.id === input.previous && v.kind === 'playlist');
				const next = d.options.find((v) => v.id === input.next && v.kind === 'playlist');
				if (
					!next ||
					!prior ||
					!lib?.published.some((v) => v.ownerId === prior.ownerId && v.id === next.id) ||
					p.targets.some((t) => t.id === next.id)
				)
					throw conflict();
				const pos = p.targets.findIndex((t) => t.id === input.previous);
				if (pos < 0) throw conflict();
				p.targets[pos] = next;
				p.clips = clips(db, d.area, p.targets);
				p.revision++;
				const old = positions(d.area);
				delete old[id];
				prefs().write(positionSlot(d.area), old);
			}
			if (input.action === 'revoke') {
				p.revoked = true;
				p.revision++;
			}
			if (input.action === 'extend') {
				if (input.through <= p.through) throw conflict();
				duration(p.startsOn, input.through);
				p.through = input.through;
				p.revision++;
			}
		}
		data.ops[input.operationId] = key;
		prefs().write(slot(d.area), data);
	}
	return {
		async updates(playlistId, cursor) {
			const { tenantId } = allowedCaller(ctx, 'physio.media.assign');
			const area = { tenantId, scope: 'physio' as const };
			if (!ctx.can('physio.read') || !ctx.booked('physio')) throw mockError(ctx, 'forbidden', 'error.forbidden');
			const lib = library(db, area);
			const current = lib?.records.find((r) => r.id === playlistId)?.currentVersionId;
			const rows = load(area)
				.plans.filter((p) => !p.revoked && p.through >= localDay(db, area) && (!cursor || p.id > cursor))
				.sort((a, b) => a.id.localeCompare(b.id))
				.flatMap((p) =>
					p.targets
						.filter((t) => t.id !== current && lib?.published.some((v) => v.ownerId === playlistId && v.id === t.id))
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
		},
		async desk(scope, id) {
			const { data, area: _, ...d } = subject(scope, id);
			return { ...d, plans: data.plans.filter((p) => p.recipient === id) };
		},
		async invite(id, email) {
			const d = subject('physio', id);
			if (
				!d.enabled ||
				!d.addresses.includes(email.toLowerCase()) ||
				new Set(
					db
						.table('partyContactPoints')
						.filter(
							(p) =>
								p.tenantId === d.area.tenantId &&
								p.channel === 'email' &&
								p.value.trim().toLowerCase() === email.toLowerCase() &&
								db.table('parties').some((a) => a.id === p.partyId && !a.archived),
						)
						.map((p) => p.partyId),
				).size !== 1
			)
				throw mockError(ctx, 'conflict', 'error.media_viewer.address');
			return publicRoutes.mediaViewer(d.area.tenantId, 'physio', issueMockViewerInvitation(d.area, id, email));
		},
		async save(scope, id, input) {
			change(scope, id, input.planId, input);
		},
		async change(scope, id, planId, input) {
			change(scope, id, planId, input);
		},
	};
}

export function affectedMockPlans(
	db: WorkspaceCache,
	ctx: RequestContext,
	scope: MediaScope,
	kind: 'video' | 'playlist',
	id: string,
) {
	const { tenantId } = allowedCaller(ctx, mediaPermission(scope, 'publish')),
		area = { tenantId, scope },
		lib = library(db, area),
		today = localDay(db, area);
	const versions = new Set(lib?.published.filter((p) => p.kind === kind && p.ownerId === id).map((p) => p.id));
	const plans = load(area).plans.filter(
		(p) =>
			!p.revoked &&
			p.through >= today &&
			(p.targets.some((t) => versions.has(t.id)) || p.clips.some((c) => versions.has(c.versionId))),
	);
	const links =
		ctx.can(mediaPermission(scope, 'assign')) && ctx.can(scope === 'physio' ? 'physio.read' : 'spitex.read')
			? plans.slice(0, 100).map((p) => ({ planId: p.id, recipientId: p.recipient, through: p.through }))
			: [];
	return { count: plans.length, links };
}
