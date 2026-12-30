import { changePlan, newPlan, type ChangePlan, type NewPlan } from '@clinks/contracts/media-assignments';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { canChangePlan, personalPlanActions, planSelection, validPlanPeriod } from '@clinks/domain/personal-plans';
import { type StoredPlan } from './plan-store.ts';
import { clips } from './plan-library.ts';
import type { planSubject } from './plan-subject.ts';

type Subject = Omit<ReturnType<typeof planSubject>, 'addresses'>;
type Errors = Pick<RequestContext, 'localize'>;
type ChangeContext = {
	ctx: Errors;
	d: Subject;
	recipient: string;
	id: string;
	conflict: () => Error;
	existing: (id: string, revision: number, through?: string) => StoredPlan;
};

export function writePlan(ctx: Errors, d: Subject, recipient: string, id: string, raw: NewPlan | ChangePlan) {
	const parsed = 'targets' in raw ? newPlan.safeParse(raw) : changePlan.safeParse(raw);
	if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
	const input = parsed.data;
	const conflict = () => mockError(ctx, 'conflict', 'error.conflict');
	const action = 'targets' in input ? 'issue' : input.action;
	if (!d.verified && personalPlanActions[action].requiresAddress) throw conflict();
	const data = d.store.load();
	const key = JSON.stringify([recipient, id, input]);
	if (data.ops[input.operationId]) {
		if (data.ops[input.operationId] !== key) throw conflict();
		return;
	}
	const existing = (id: string, revision: number, through?: string) => {
		const p = data.plans.find((p) => p.id === id && p.recipient === recipient);
		if (!p || !canChangePlan(p, revision, through)) throw conflict();
		return p;
	};

	const change = { ctx, d, recipient, id, conflict, existing };
	if ('targets' in input) issuePlan(change, data.plans, input);
	else changePlanDetails(change, input);
	data.ops[input.operationId] = key;
	d.store.save(data, action === 'updatePlaylist' ? id : undefined);
}

function issuePlan({ ctx, d, recipient, id, conflict, existing }: ChangeContext, plans: StoredPlan[], input: NewPlan) {
	if (!d.enabled) throw mockError(ctx, 'forbidden', 'error.forbidden');
	if (!validPlanPeriod(input.startsOn, input.through, d, 'issue'))
		throw mockError(ctx, 'validation', 'error.validation');
	const selected = planSelection(input.targets, d.options);
	if (!selected || plans.some((p) => p.id === id)) throw conflict();
	if (input.replaces) {
		const old = existing(input.replaces.planId, input.replaces.revision);
		old.revoked = true;
		old.revision++;
	}
	plans.push({
		recipient,
		id,
		revision: 1,
		revoked: false,
		position: null,
		startsOn: input.startsOn,
		through: input.through,
		instruction: input.instruction,
		targets: selected,
		clips: clips(d.versions, selected),
	});
}
function changePlanDetails({ ctx, d, id, conflict, existing }: ChangeContext, input: ChangePlan) {
	const plan = existing(id, input.revision, input.action === 'extend' ? input.through : undefined);
	switch (input.action) {
		case 'revoke':
			plan.revoked = true;
			plan.revision++;
			break;
		case 'extend':
			if (!validPlanPeriod(plan.startsOn, input.through, d, 'extend'))
				throw mockError(ctx, 'validation', 'error.validation');
			plan.through = input.through;
			plan.revision++;
			break;
		case 'updatePlaylist':
			changePlaylist(d, plan, input, conflict);
			break;
		case 'resend':
			break;
	}
}
function changePlaylist(
	d: Subject,
	p: StoredPlan,
	input: Extract<ChangePlan, { action: 'updatePlaylist' }>,
	conflict: () => Error,
) {
	if (d.area.scope !== 'physio' || !d.enabled || p.through < d.today) throw conflict();
	const index = d.versions;
	const prior = index.get('playlist', input.previous);
	const next = d.options.find((v) => v.id === input.next && v.kind === 'playlist');
	if (
		!next ||
		!prior ||
		index.get('playlist', next.id)?.ownerId !== prior.ownerId ||
		p.targets.some((t) => t.id === next.id)
	)
		throw conflict();
	const pos = p.targets.findIndex((t) => t.kind === 'playlist' && t.id === input.previous);
	if (pos < 0) throw conflict();
	p.targets[pos] = next;
	p.clips = clips(index, p.targets);
	p.revision++;
}
