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
				} else if (input.action === 'resend') {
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
				if (!('action' in input) || input.action !== 'revoke') await notify(tx, s, a, r.email);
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
