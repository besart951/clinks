import { toast } from 'svelte-sonner';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { timeToMinutes, minutesToTime } from '@clinks/domain/dates';
import type { CalendarDate } from '@clinks/domain/records';
import { teamCapacity, validWindows, type PersonCapacity, type ShiftWindow } from '@clinks/domain/spitex-capacity';
import type { WindowChange } from '@clinks/contracts/spitex-capacity';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { ApiError } from '../../data/api-error.ts';

type Load = { people: PersonCapacity[]; timeZone: string } | { error: string };

export class TeamCapacity {
	readonly resource: Resource<Load>;
	readonly workspace: Workspace;
	readonly weekStart: CalendarDate;
	readonly dates: CalendarDate[];
	day = $state<CalendarDate | null>(null);
	editor = $state<WindowDraft | null>(null);
	constructor(workspace: Workspace, weekStart: CalendarDate, day: CalendarDate) {
		this.workspace = workspace;
		this.weekStart = weekStart;
		this.day = day;
		this.dates = Array.from({ length: 7 }, (_, i) => shiftDate(weekStart, i));
		this.resource = new Resource(
			workspace.db,
			[
				'appointments',
				'workWindows',
				'employeeFacets',
				'targetTimes',
				'workDays',
				'workAccounts',
				'memberships',
				'roles',
			],
			async () => {
				try {
					const [plan, bookings] = await Promise.all([
						workspace.capacity.get(weekStart),
						workspace.api.appointments.list(),
					]);
					return { people: teamCapacity(plan, bookings), timeZone: plan.timeZone };
				} catch (e) {
					return { error: workspace.message(e) };
				}
			},
		);
	}
	get ready() {
		const sync = this.workspace.sync;
		return !sync || !!(sync.connected && sync.lastSyncedAt);
	}
	connect() {
		const stop = this.resource.connect();
		// A planning lead does not receive personnel records via PowerSync. Refresh the limited projection while open.
		const refresh = () => {
			if (!document.hidden) void this.resource.reload(true);
		};
		const timer = window.setInterval(refresh, 30000);
		window.addEventListener('focus', refresh);
		return () => {
			stop();
			window.clearInterval(timer);
			window.removeEventListener('focus', refresh);
		};
	}
	edit(person: PersonCapacity, name: string) {
		this.editor = new WindowDraft(this, person, name);
	}
}

type Item = { weekday: number; from: string; to: string };
function view({ weekday, startMinute, endMinute }: ShiftWindow): Item {
	return { weekday, from: minutesToTime(startMinute), to: minutesToTime(endMinute % 1440) };
}
export class WindowDraft {
	readonly model: TeamCapacity;
	readonly person: PersonCapacity;
	readonly name: string;
	rows = $state<Item[]>([]);
	busy = $state(false);
	message = $state('');
	error = $state('');
	changed = $state(false);
	constructor(model: TeamCapacity, person: PersonCapacity, name: string) {
		this.model = model;
		this.person = person;
		this.name = name;
		this.rows = person.windows.map(view);
	}
	get workspace() {
		return this.model.workspace;
	}
	get windows() {
		return this.rows.map(({ weekday, from, to }) => ({
			weekday,
			startMinute: timeToMinutes(from),
			endMinute: to === '00:00' ? 1440 : timeToMinutes(to),
		}));
	}
	get dirty() {
		return JSON.stringify(this.windows) !== JSON.stringify(this.person.windows);
	}
	add(weekday: number) {
		const last = this.rows.filter((w) => w.weekday === weekday).at(-1);
		const from = last?.to ?? '08:00';
		const start = timeToMinutes(from);
		const to = Number.isFinite(start) ? minutesToTime(Math.min(1440, start + 240) % 1440) : '';
		this.rows.push({ weekday, from, to });
		this.error = '';
	}
	remove(item: Item) {
		this.rows = this.rows.filter((r) => r !== item);
		this.error = '';
	}
	async copy() {
		if (this.busy) return;
		this.busy = true;
		this.error = this.message = '';
		try {
			const prior = await this.workspace.capacity.get(shiftDate(this.model.weekStart, -7));
			const empty = (row: ShiftWindow) => !this.rows.some((w) => w.weekday === row.weekday);
			const source = prior.people.find((p) => p.userId === this.person.userId);
			const more = source?.windows.filter(empty) ?? [];
			this.rows.push(...more.map(view));
			this.message = this.workspace.t(more.length ? 'ui.ws.capacity.copied' : 'ui.ws.capacity.no_copy');
		} catch (e) {
			this.error = this.workspace.message(e);
		} finally {
			this.busy = false;
		}
	}
	async save() {
		if (this.busy) return false;
		this.message = '';
		const windows = this.windows;
		if (windows.length > 70 || !validWindows(windows)) {
			this.error = this.workspace.t(windows.length > 70 ? 'ui.ws.capacity.limit_count' : 'ui.ws.capacity.invalid');
			return false;
		}
		const request: WindowChange = {
			weekStart: this.model.weekStart,
			userId: this.person.userId,
			revision: this.person.revision,
			windows,
		};
		this.busy = true;
		try {
			await this.workspace.capacity.save(request);
			toast.success(this.workspace.t('ui.ws.capacity.saved'));
			this.model.editor = null;
			await this.model.resource.reload(true);
			return true;
		} catch (e) {
			this.changed = e instanceof ApiError && e.code === 'conflict';
			this.error = this.changed ? this.workspace.t('ui.ws.capacity.conflict') : this.workspace.message(e);
			return false;
		} finally {
			this.busy = false;
		}
	}
}
