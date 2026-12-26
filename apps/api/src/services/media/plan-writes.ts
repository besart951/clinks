import { sql } from 'kysely';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { NewPlan, ChangePlan } from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { uuid, hashSecret, sameBytes } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { pickLocale, translate } from '../../i18n.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { requirePermission, withPermission, type MemberScope } from '../permissions.ts';
import { audit } from '../audit.ts';
import { readLibrarySettings } from './settings.ts';
import { changeMediaGrant, type GrantActor } from './grants.ts';
import { enqueuePrivateMail } from '../private-mail.ts';
import { defaultSender } from '../mail-senders.ts';
import { planOptions, planRecipient, readPlans } from './plan-reads.ts';

const conflict = () => new ApiError(409, 'error.conflict');
const invalid = () => new ApiError(400, 'error.validation');
type Recipient = Awaited<ReturnType<typeof planRecipient>>;
async function notify(tx: Tx, s: Services, ctx: ViewerContext, email: string) {
	const tenant = await tx
		.selectFrom('tenants')
		.select('locale')
		.where('id', '=', ctx.tenantId)
		.executeTakeFirstOrThrow();
	const lang = pickLocale(tenant.locale),
		subject = translate(lang, 'mail.media_viewer.subject');
	return enqueuePrivateMail(tx, s, ctx.tenantId, {
		kind: 'system',
		mediaScope: ctx.scope,
		to: email,
		file: false,
		subject,
		sender: await defaultSender(tx, 'business'),
		content: {
			blocks: [
				{
					kind: 'button',
					label: translate(lang, 'mail.media_viewer.open'),
					href: webLink(s.config.WEB_ORIGIN, publicRoutes.mediaViewer(ctx.tenantId, ctx.scope)),
				},
			],
		},
	});
}
async function validateDays(tx: Tx, ctx: ViewerContext, start: string, through: string, now: Date, newPlan: boolean) {
	const { minDays, maxDays } = await readLibrarySettings(tx, ctx.tenantId, ctx.scope);
	const {
		rows: [r],
	} = await sql<{
		days: number;
		startsAt: Date;
		endsAt: Date;
		today: string;
	}>`SELECT (${through}::date-${start}::date+1) AS days,
 ${start}::date::timestamp AT TIME ZONE time_zone AS starts_at,(${through}::date+1)::timestamp AT TIME ZONE time_zone AS ends_at,
 (${now}::timestamptz AT TIME ZONE time_zone)::date AS today FROM tenants WHERE id=${ctx.tenantId}`.execute(tx);
	if (r.days < minDays || r.days > maxDays || (newPlan && start < r.today) || r.endsAt <= now) throw invalid();
	return { startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString() };
}
async function operation(
	tx: Tx,
	a: GrantActor,
	id: string,
	planId: string,
	recipient: string,
	input: NewPlan | ChangePlan,
) {
	const digest = hashSecret(JSON.stringify([recipient, planId, input]));
	const row = await sql<{
		id: string;
	}>`INSERT INTO auth.media_plan_operations(id,tenant_id,scope,plan_id,actor_id,digest) VALUES(${id},${a.tenantId},${a.scope},${planId},${a.actorId},${digest}) ON CONFLICT DO NOTHING RETURNING id`.execute(
		tx,
	);
	if (row.rows.length) return true;
	const {
		rows: [old],
	} = await sql<{
		digest: Buffer;
	}>`SELECT digest FROM auth.media_plan_operations WHERE id=${id} AND actor_id=${a.actorId} AND plan_id=${planId} AND scope=${a.scope}`.execute(
		tx,
	);
	if (!old || !sameBytes(old.digest, digest)) throw conflict();
	return false;
}
async function grants(tx: Tx, a: GrantActor, viewerId: string, id: string) {
	return tx
		.selectFrom('auth.mediaGrants')
		.select(['id', 'revision'])
		.where('viewerId', '=', viewerId)
		.where('scope', '=', a.scope)
		.where('source', '=', 'personal')
		.where('sourceId', '=', id)
		.where('revokedAt', 'is', null)
		.orderBy('id')
		.execute();
}
async function change(
	tx: Tx,
	a: GrantActor,
	viewerId: string,
	planId: string,
	revision: number,
	now: Date,
	through?: string,
) {
	const {
		rows: [plan],
	} = await sql<{ startsOn: string; through: string; revision: number; revoked: boolean }>`
 SELECT starts_on,through,revision,revoked FROM auth.media_plans WHERE id=${planId} AND scope=${a.scope} AND viewer_id=${viewerId} FOR UPDATE`.execute(
		tx,
	);
	if (!plan || plan.revoked || plan.revision !== revision || (through && through <= plan.through)) throw conflict();
	const endsAt = through ? (await validateDays(tx, a, plan.startsOn, through, now, false)).endsAt : null;
	for (const g of await grants(tx, a, viewerId, planId)) {
		const key = { operationId: uuid(), grantId: g.id, revision: g.revision };
		await changeMediaGrant(
			tx,
			{ ...a, actorId: null },
			endsAt ? { ...key, action: 'extend', endsAt } : { ...key, action: 'revoke' },
			now,
		);
	}
	await sql`UPDATE auth.media_plans SET through=coalesce(${through ?? null}::date,through),revoked=${!through},revision=revision+1 WHERE id=${planId}`.execute(
		tx,
	);
}
async function replacePlaylist(
	tx: Tx,
	a: GrantActor,
	viewerId: string,
	planId: string,
	input: Extract<ChangePlan, { action: 'updatePlaylist' }>,
	now: Date,
) {
	if (a.scope !== 'physio' || !(await readLibrarySettings(tx, a.tenantId, a.scope)).personalAssignments)
		throw forbidden();
	const {
		rows: [item],
	} = await sql<{ id: string; grantId: string; revision: number; startsAt: Date; endsAt: Date }>`
 SELECT i.id,g.id grant_id,g.revision,g.starts_at,g.ends_at
 FROM auth.media_plan_items i JOIN auth.media_plans p ON p.id=i.plan_id
 JOIN auth.media_grants g ON g.id=i.grant_id
 JOIN media_playlist_versions old ON old.id=g.playlist_version_id
 JOIN media_playlists l ON l.id=old.playlist_id
 JOIN media_playlist_versions current ON current.id=l.current_version_id
 WHERE p.tenant_id=${a.tenantId} AND p.scope=${a.scope} AND p.id=${planId} AND p.viewer_id=${viewerId}
 AND p.revision=${input.revision} AND NOT p.revoked AND g.source='personal' AND g.source_id=p.id
 AND g.viewer_id=p.viewer_id AND g.revoked_at IS NULL AND g.ends_at>${now} AND g.playlist_version_id=${input.previous}
 AND NOT l.blocked AND current.id=${input.next} AND current.personal_eligible AND current.id<>old.id
 AND NOT EXISTS(SELECT FROM auth.media_plan_items other JOIN auth.media_grants x ON x.id=other.grant_id WHERE other.plan_id=p.id AND x.playlist_version_id=current.id)
 FOR UPDATE OF p,i,g,l`.execute(tx);
	if (!item) throw conflict();
	const actor = { ...a, actorId: null };
	const grantId = uuid();
	await changeMediaGrant(
		tx,
		actor,
		{
			action: 'issue',
			operationId: uuid(),
			grantId,
			source: 'personal',
			sourceId: planId,
			viewerId,
			target: { kind: 'playlist', id: input.next },
			startsAt: item.startsAt.toISOString(),
			endsAt: item.endsAt.toISOString(),
		},
		now,
	);
	await changeMediaGrant(
		tx,
		actor,
		{ action: 'revoke', operationId: uuid(), grantId: item.grantId, revision: item.revision },
		now,
	);
	await sql`UPDATE auth.media_plan_items SET grant_id=${grantId} WHERE id=${item.id} AND plan_id=${planId}`.execute(tx);
	// A running workout owns its own stable positions. A legacy numeric index is ambiguous after reordering.
	await sql`UPDATE auth.media_plans SET revision=revision+1,position_index=NULL,position_seconds=NULL WHERE id=${planId} AND viewer_id=${viewerId}`.execute(
		tx,
	);
}
export function planAdministration(s: Services) {
	function scoped<T>(
		claims: AccessClaims,
		scope: MediaScope,
		id: string,
		reserve: boolean,
		fn: (tx: Tx, a: GrantActor, r: Recipient) => Promise<T>,
	) {
		return withPermission(s.db, claims, mediaPermission(scope, 'assign'), async (tx, m: MemberScope) => {
			await requirePermission(tx, m.tenantId, m.userId, scope === 'physio' ? 'physio.read' : 'spitex.read');
			if (
				scope === 'physio' &&
				!(await tx
					.selectFrom('party_roles')
					.select('id')
					.where('partyId', '=', id)
					.where('role', '=', 'patient')
					.executeTakeFirst())
			)
				throw forbidden();
			const a = { scope, tenantId: m.tenantId, actorId: m.userId };
			return asTenantSystem(tx, m, async (tx) => fn(tx, a, await planRecipient(tx, a, id, reserve)));
		});
	}
	return {
		updates: (claims: AccessClaims, playlistId: string, cursor?: string) =>
			withPermission(s.db, claims, 'physio.media.assign', async (tx, m) => {
				await requirePermission(tx, m.tenantId, m.userId, 'physio.read');
				return asTenantSystem(tx, m, async (db) => {
					const { rows } = await sql<{
						planId: string;
						recipientId: string;
						revision: number;
						title: string;
						through: string;
						previous: string;
						itemId: string;
					}>`SELECT i.id item_id,p.id plan_id,v.party_id recipient_id,p.revision,p.through,old.id previous,old.details->>'title' title
 FROM auth.media_plan_items i JOIN auth.media_plans p ON p.id=i.plan_id JOIN auth.media_viewers v ON v.id=p.viewer_id
 JOIN auth.media_grants g ON g.id=i.grant_id JOIN media_playlist_versions old ON old.id=g.playlist_version_id
 JOIN media_playlists l ON l.id=old.playlist_id JOIN parties party ON party.id=v.party_id
 WHERE p.tenant_id=${m.tenantId} AND p.scope='physio' AND NOT p.revoked AND NOT l.blocked AND NOT party.archived AND g.revoked_at IS NULL
 AND EXISTS(SELECT FROM party_roles r WHERE r.party_id=party.id AND r.role='patient')
 AND l.id=${playlistId} AND old.id<>l.current_version_id AND g.ends_at>${s.now()}
 AND (${cursor ?? null}::uuid IS NULL OR i.id>${cursor ?? null}::uuid) ORDER BY i.id LIMIT 51`.execute(db);
					return {
						items: rows.slice(0, 50).map(({ itemId: _, ...row }) => row),
						cursor: rows.length > 50 ? rows[49]?.itemId : undefined,
					};
				});
			}),
		desk: (claims: AccessClaims, scope: MediaScope, id: string) =>
			scoped(claims, scope, id, false, async (tx, a, r) => {
				const {
					personalAssignments: enabled,
					minDays,
					maxDays,
					defaultDays,
				} = await readLibrarySettings(tx, a.tenantId, scope);
				const {
					rows: [{ today }],
				} = await sql<{
					today: string;
				}>`SELECT (${s.now()}::timestamptz AT TIME ZONE time_zone)::date AS today FROM tenants WHERE id=${a.tenantId}`.execute(
					tx,
				);
				return {
					enabled,
					minDays,
					maxDays,
					defaultDays,
					today,
					verified: (!!r.viewerId && r.current) || scope === 'spitex',
					addresses: r.addresses,
					options: enabled ? await planOptions(tx, a) : [],
					plans: r.viewerId ? await readPlans(tx, a, r.viewerId, false, s.now()) : [],
				};
			}),
		save: (
			claims: AccessClaims,
			scope: MediaScope,
			id: string,
			planId: string,
			input: NewPlan | ChangePlan,
			caller: Caller,
		) =>
			scoped(claims, scope, id, true, async (tx, a, r) => {
				if (!r.viewerId || !r.email) throw conflict();
				// Withdrawing works whatever happened to the address; anything that reaches the patient needs it current.
				if (!r.current && !('action' in input && input.action === 'revoke')) throw conflict();
				const now = s.now();
				if (!(await operation(tx, a, input.operationId, planId, id, input))) return;
				if ('targets' in input) {
					if (!(await readLibrarySettings(tx, a.tenantId, scope)).personalAssignments) throw forbidden();
					const options = await planOptions(tx, a);
					if (!input.targets.every((t) => options.some((o) => o.kind === t.kind && o.id === t.id))) throw conflict();
					const window = await validateDays(tx, a, input.startsOn, input.through, now, true);
					if (input.replaces) await change(tx, a, r.viewerId, input.replaces.planId, input.replaces.revision, now);
					const { rows } =
						await sql`INSERT INTO auth.media_plans(id,tenant_id,scope,viewer_id,instruction,starts_on,through) VALUES(${planId},${a.tenantId},${scope},${r.viewerId},${input.instruction},${input.startsOn},${input.through}) ON CONFLICT DO NOTHING RETURNING id`.execute(
							tx,
						);
					if (!rows.length) throw conflict();
					for (const [position, target] of input.targets.entries()) {
						const grantId = uuid();
						await changeMediaGrant(
							tx,
							{ ...a, actorId: null },
							{
								action: 'issue',
								operationId: uuid(),
								grantId,
								source: 'personal',
								sourceId: planId,
								viewerId: r.viewerId,
								target,
								...window,
							},
							now,
						);
						await sql`INSERT INTO auth.media_plan_items(id,tenant_id,scope,plan_id,position,grant_id) VALUES(${uuid()},${a.tenantId},${scope},${planId},${position},${grantId})`.execute(
							tx,
						);
					}
				} else if (input.action === 'updatePlaylist') await replacePlaylist(tx, a, r.viewerId, planId, input, now);
				else if (input.action === 'resend') {
					const { rows } =
						await sql`SELECT id FROM auth.media_plans WHERE id=${planId} AND scope=${scope} AND viewer_id=${r.viewerId} AND revision=${input.revision} AND NOT revoked FOR UPDATE`.execute(
							tx,
						);
					if (!rows.length) throw conflict();
				} else
					await change(
						tx,
						a,
						r.viewerId,
						planId,
						input.revision,
						now,
						input.action === 'extend' ? input.through : undefined,
					);
				if (!('action' in input) || (input.action !== 'revoke' && input.action !== 'updatePlaylist'))
					await notify(tx, s, a, r.email);
				await audit(
					tx,
					{
						actorId: a.actorId,
						tenantId: a.tenantId,
						target: planId,
						action: 'media.plan.' + ('action' in input ? input.action : 'issue'),
					},
					caller,
				);
			}),
	};
}
