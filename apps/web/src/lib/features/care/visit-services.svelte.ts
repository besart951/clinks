import type { Appointment } from '@clinks/domain/appointments';
import {
	billableMinutes,
	klvCategories,
	orderOn,
	type CareOrder,
	type CareOrderItem,
	type KlvCategory,
	type VisitService,
} from '@clinks/domain/care-services';
import { startOfMonth } from '@clinks/domain/dates';
import type { WorkspaceApi } from '../../data/workspace-api.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { CalendarDate } from '@clinks/domain/records';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { Resource } from '../../state/resource.svelte.ts';
import { careTables, careTimeZone, loadCare, minuteStep, type CareData, type CareReader } from './care-data.ts';

type VisitContext = CareReader & {
	readonly session: Pick<Workspace['session'], 'tenant' | 'user'>;
	readonly api: { readonly visitServices: Pick<WorkspaceApi['visitServices'], 'create' | 'update' | 'remove'> };
};

/** A line of the visit's checklist: an item of the order, or a service recorded outside it. */
export type ChecklistLine = {
	key: string;
	category: KlvCategory;
	activity: string;
	outsideOrder: boolean;
	service: VisitService | null;
};

/** What a staff member records on one visit: the order's items, ticked and timed, and what was done beyond them. */
export class VisitServices {
	readonly resource: Resource<CareData>;
	busy = $state(false);
	error = $state('');
	#workspace: VisitContext;
	#visit: Appointment;

	constructor(workspace: VisitContext, visit: Appointment) {
		this.#workspace = workspace;
		this.#visit = visit;
		this.resource = new Resource(workspace.changes, careTables, () => loadCare(workspace, visit));
	}

	get #date(): CalendarDate {
		return calendarDateIn(this.#visit.start, careTimeZone(this.#workspace));
	}

	get order(): CareOrder | null {
		const partyId = this.#visit.partyId;
		return partyId ? (orderOn(this.resource.data?.orders ?? [], partyId, this.#date) ?? null) : null;
	}

	get services(): VisitService[] {
		return this.resource.data?.services ?? [];
	}

	/** The month of the visit is closed: nothing can be changed any more. */
	get locked(): boolean {
		const month = startOfMonth(this.#date);
		return (this.resource.data?.months ?? []).some((row) => row.partyId === this.#visit.partyId && row.month === month);
	}

	get lines(): ChecklistLine[] {
		const services = this.services;
		const fromOrder = (this.order?.items ?? []).map((item: CareOrderItem) => ({
			key: item.id,
			category: item.category,
			activity: item.activity,
			outsideOrder: false,
			service:
				services.find((s) => !s.outsideOrder && s.category === item.category && s.activity === item.activity) ?? null,
		}));
		const outside = services
			.filter((s) => s.outsideOrder || !fromOrder.some((line) => line.service?.id === s.id))
			.map((service) => ({
				key: service.id,
				category: service.category,
				activity: service.activity,
				outsideOrder: true,
				service,
			}));
		return [...fromOrder, ...outside];
	}

	/** Minutes per category as billed for this visit (in units of five, at least ten). */
	get billed(): Record<KlvCategory, number> {
		const minutes = { a: 0, b: 0, c: 0 };
		for (const service of this.services) minutes[service.category] += service.minutes;
		for (const category of klvCategories) minutes[category] = billableMinutes(minutes[category]);
		return minutes;
	}

	get total(): number {
		return this.services.reduce((sum, service) => sum + service.minutes, 0);
	}

	/** Tick a line with ten minutes, or untick it. */
	toggle(line: ChecklistLine) {
		return line.service ? this.#run(() => this.#remove(line.service!)) : this.setMinutes(line, 10);
	}

	setMinutes(line: Pick<ChecklistLine, 'category' | 'activity' | 'outsideOrder' | 'service'>, minutes: number) {
		const value = Math.round(minutes / minuteStep) * minuteStep;
		return this.#run(async () => {
			if (value <= 0) return line.service ? this.#remove(line.service) : undefined;
			if (line.service) {
				await this.#workspace.api.visitServices.update(line.service.id, line.service.revision, { minutes: value });
				return;
			}
			const userId = this.#workspace.session.user?.id;
			if (!userId || !this.#visit.partyId) return;
			await this.#workspace.api.visitServices.create({
				appointmentId: this.#visit.id,
				partyId: this.#visit.partyId,
				userId,
				category: line.category,
				activity: line.activity,
				minutes: value,
				outsideOrder: line.outsideOrder,
			});
		});
	}

	addOutside(category: KlvCategory, activity: string, minutes: number) {
		return this.setMinutes({ category, activity: activity.trim(), outsideOrder: true, service: null }, minutes);
	}

	#remove(service: VisitService) {
		return this.#workspace.api.visitServices.remove(service.id);
	}

	async #run(action: () => Promise<unknown>) {
		this.busy = true;
		this.error = '';
		try {
			await action();
			// The steppers stay locked until the list shows the write: the next step builds on its minutes and revision.
			await this.resource.reload(true);
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		} finally {
			this.busy = false;
		}
	}
}
