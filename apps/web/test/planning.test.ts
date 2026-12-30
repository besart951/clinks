import { planningData } from '../src/lib/features/spitex/planning-data.ts';
import type { VisitNeed, WeekRelease } from '@clinks/domain/care';
import { it, expect, vi } from 'vitest';
import { newId, type AppointmentId } from '@clinks/domain/ids';
import { toCalendarDate, startOfWeek } from '@clinks/domain/dates';
import type { DropCommand } from '@clinks/contracts/tour';
import type { Appointment } from '@clinks/domain/appointments';
import { StoragePreferences } from '../src/lib/platform/web-storage.ts';
import { GridSelection } from '../src/lib/features/calendar/time-grid.svelte.ts';
import { TourActions } from '../src/lib/features/spitex/tour-actions.svelte.ts';
import { VisitPanelModel } from '../src/lib/features/spitex/visit-panel.svelte.ts';
import { PlanningModel } from '../src/lib/features/spitex/planning.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { reportSource } from './support/report.ts';

function planning() {
	const { env, user, source } = reportSource();
	const tenantId = source.session.tenantId!;
	const session = { ...source.session, scopeVersion: 0 };
	const notify = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
	const pending = Promise.withResolvers<void>();
	const capacity = {
		place: vi.fn(async (command: DropCommand) => {
			await pending.promise;
			return command.expected;
		}),
		slots: vi.fn(async () => slots),
		ensureWeek: vi.fn(async () => ({ created: 0 })),
	};
	const row = env.db.table('appointments').find((a) => a.tenantId === tenantId)!;
	const visits: Appointment[] = [13, 14].map((hour) => ({
		...row,
		id: newId<AppointmentId>(),
		status: 'planned',
		kind: 'spitex',
		assigneeId: null,
		reserveState: null,
		billedInvoiceId: null,
		start: '2027-01-05T' + hour + ':00:00.000Z',
		end: '2027-01-05T' + hour + ':30:00.000Z',
		arrivalWindow: null,
		durationOnly: false,
	}));
	const date = toCalendarDate(visits[0].start);
	const slots = {
		date,
		timeZone: 'America/New_York',
		people: [
			{
				userId: user.id,
				confirmed: true,
				free: [{ start: Date.parse(visits[0].start), end: Date.parse(visits[1].end) }],
			},
		],
	};
	const workspace = {
		...workspaceActions((k) => k, notify),
		notify,
		changes: env.db,
		api: env.api,
		platform: { preferences: new StoragePreferences(null) },
		capacity,
		session,
	};
	const model = new PlanningModel(workspace, date);
	model.resource.data = {
		slots,
		weekStart: startOfWeek(date),
		visits,
		needs: [],
		parties: new Map(),
		clients: [],
		release: null,
	};
	const reload = vi.spyOn(model.resource, 'reload').mockResolvedValue(undefined);
	return { model, workspace, session, notify, pending, capacity, staff: [{ id: user.id }], reload, visits, date };
}

it('prevents a second batch from submitting the same open visits', async () => {
	const { model, staff, capacity, pending, notify, reload } = planning();
	const first = model.autoAssign(staff);
	const second = model.autoAssign(staff);
	pending.resolve();
	await Promise.all([first, second]);
	expect(capacity.place).toHaveBeenCalledTimes(2);
	expect(capacity.place.mock.calls.map(([cmd]) => cmd.target)).toEqual([480, 540]);
	expect(notify.success).toHaveBeenCalledOnce();
	expect(reload).toHaveBeenCalledOnce();
});
it('does not send the second visit into a different session', async () => {
	const { model, staff, session, capacity, pending, notify, reload } = planning();
	const run = model.autoAssign(staff);
	expect(capacity.place).toHaveBeenCalledOnce();
	session.scopeVersion++;
	pending.resolve();
	await run;
	expect(capacity.place).toHaveBeenCalledOnce();
	expect(notify.success).not.toHaveBeenCalled();
	expect(reload).not.toHaveBeenCalled();
});
it('moves a visit using the device clock but checks the arrival window on the office clock', () => {
	const { model, staff, visits } = planning();
	const visit = { ...visits[0], arrivalWindow: { from: '08:00', to: '08:30' } };
	expect(model.moveTimes(visit, staff[0].id, null).outside).toBe(false);
});
it('never publishes the next week using the still visible data of the previous one', async () => {
	const { model, workspace } = planning();
	const create = vi.spyOn(workspace.api.weekReleases, 'create').mockRejectedValue(new Error('wrong week'));
	const confirm = model.changeRelease(null);
	model.setDate('2027-01-12');
	await confirm();
	expect(create).not.toHaveBeenCalled();
	expect(model.weekSummary).toEqual({ visits: 0, people: 0, open: 0 });
});

it('reloads the actual assignments after a partial failure and releases the submit guard', async () => {
	const { capacity, model, reload, notify, staff } = planning();
	capacity.place.mockImplementationOnce(async (cmd) => cmd.expected).mockRejectedValueOnce(new Error('conflict'));
	await model.autoAssign(staff);
	expect(model.assigning).toBe(false);
	expect(capacity.place).toHaveBeenCalledTimes(2);
	expect(reload).toHaveBeenCalledOnce();
	expect(notify.success).not.toHaveBeenCalled();
	expect(notify.error).toHaveBeenCalledOnce();
});

it('applies two confirmations only once and never withdraws another release', async () => {
	const { workspace, model, staff, date } = planning();
	const create = vi.spyOn(workspace.api.weekReleases, 'create');
	const pending = Promise.withResolvers<WeekRelease>();
	const release: WeekRelease = {
		id: newId(),
		tenantId: workspace.session.tenantId!,
		createdAt: '',
		updatedAt: '',
		revision: 1,
		releasedBy: staff[0].id,
		weekStart: startOfWeek(date),
	};
	create.mockReturnValue(pending.promise);
	const confirm = model.changeRelease(null);
	const first = confirm();
	const second = confirm();
	pending.resolve(release);
	await Promise.all([first, second]);
	expect(create).toHaveBeenCalledOnce();
	expect(create).toHaveBeenCalledWith({ releasedBy: staff[0].id, weekStart: release.weekStart });
	const remove = vi.spyOn(workspace.api.weekReleases, 'remove');
	model.resource.patch((data) => ({ ...data, release }));
	const withdraw = model.changeRelease(release);
	model.resource.patch((data) => ({ ...data, release: { ...release, id: newId() } }));
	await withdraw();
	expect(remove).not.toHaveBeenCalled();
});

it('waits for the matching plan once and retries offline week generation on refresh', async () => {
	const { workspace, capacity, date } = planning();
	const load = planningData(workspace, (v) => v);
	const gate = Promise.withResolvers<{ created: number }>();
	const needs: VisitNeed[] = [
		{
			id: newId(),
			partyId: newId(),
			tenantId: workspace.session.tenantId!,
			createdAt: '',
			updatedAt: '',
			revision: 1,
			startsOn: date,
			endsOn: date,
			weekdays: [2],
			startTime: '09:00',
			durationMinutes: 30,
			title: 'visit',
			arrivalWindow: null,
			notes: '',
			weeklyPlan: { until: null },
		},
	];
	vi.spyOn(workspace.api.visitNeeds, 'list').mockResolvedValue(needs);
	capacity.ensureWeek.mockReturnValueOnce(gate.promise);
	const reads = vi.spyOn(workspace.api.appointments, 'list');
	const first = load(date);
	const second = load(date);
	await vi.waitFor(() => expect(capacity.ensureWeek).toHaveBeenCalledOnce());
	expect(reads).not.toHaveBeenCalled();
	gate.reject(new Error('offline'));
	await Promise.all([first, second]);
	expect(capacity.ensureWeek).toHaveBeenCalledOnce();
	await load(date);
	await load(date);
	expect(capacity.ensureWeek).toHaveBeenCalledTimes(2);
	needs[0].revision++;
	await load(date);
	expect(capacity.ensureWeek).toHaveBeenCalledTimes(3);
});

it('never generates a week after losing the active workspace during the load', async () => {
	const { workspace, date, session, capacity } = planning();
	const load = planningData(workspace, (v) => v);
	const gate = Promise.withResolvers<VisitNeed[]>();
	vi.spyOn(workspace.api.visitNeeds, 'list').mockReturnValueOnce(gate.promise);
	const result = load(date);
	session.scopeVersion++;
	gate.resolve([]);
	await expect(result).rejects.toMatchObject({ code: 'unauthorized' });
	expect(capacity.slots).not.toHaveBeenCalled();
	expect(capacity.ensureWeek).not.toHaveBeenCalled();
});

it('groups people for the chosen start, shows the place in the plan and saves exactly that place', async () => {
	const { model, workspace, capacity, pending, visits, staff } = planning();
	const [person] = staff;
	const other = { id: newId<typeof person.id>(), name: 'Ohne Zeit', avatarColor: '#000' };
	const context = { ...workspace, i18n: { time: (value: string) => value.slice(11, 16) } };
	const actions = new TourActions(context, model, new GridSelection());
	const people = [other, { id: person.id, name: 'Frei', avatarColor: '#fff' }] as Parameters<
		typeof VisitPanelModel.prototype.assign
	>[0]['person'][];
	const panel = new VisitPanelModel(context, actions, visits[0].id, () => people);
	expect(panel.time).toBe('08:00');
	expect(panel.in('recommended').map((row) => row.person.name)).toEqual(['Frei']);
	expect(panel.in('unavailable')).toMatchObject([{ placement: null, note: 'ui.ws.plan_panel.not_free' }]);

	const [choice] = panel.in('recommended');
	panel.point(choice);
	expect(actions.selection.proposed).toMatchObject({ key: person.id, preview: { kind: 'place', target: 480 } });
	expect(actions.projected).toEqual({ userId: person.id, minutes: 30 });
	panel.setTime('08:45');
	expect(actions.selection.proposed).toBeNull();
	expect(actions.projected).toBeNull();
	panel.setTime('12:00');
	expect(panel.in('recommended')).toEqual([]);

	panel.setTime('09:00');
	const saving = panel.assign(panel.in('recommended')[0]);
	expect(capacity.place).toHaveBeenCalledWith({
		date: '2027-01-05',
		target: 540,
		expected: expect.objectContaining({ userId: person.id, start: '2027-01-05T14:00:00.000Z' }),
	});
	pending.resolve();
	await saving;
});
