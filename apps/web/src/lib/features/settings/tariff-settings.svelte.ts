import { fieldMode } from '@clinks/domain/field-mode';
import type { PointValue, PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type TariffSettingsContext = Pick<Workspace, 'changes' | 'run'> & {
	readonly api: Pick<Workspace['api'], 'physioTariffSettings'>;
	readonly session: Pick<Workspace['session'], 'can'>;
};

export type TariffSettingsInput = Pick<PhysioTariffSettings, 'canton' | 'gln' | 'zsr'> & { pointValues: PointValue[] };

/** Settings › Tarifkatalog: one row per workspace, created on the first save. */
export class TariffSettings {
	readonly resource: Resource<PhysioTariffSettings | null>;
	#workspace: TariffSettingsContext;

	constructor(workspace: TariffSettingsContext) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, ['physioTariffSettings'], async () => {
			const rows = await workspace.api.physioTariffSettings.list();
			return rows[0] ?? null;
		});
	}

	/** The practice's tariff details edit with `settings.manage` and show as text without it. */
	get mode() {
		return fieldMode(this.#workspace.session, 'settings.manage');
	}

	/**
	 * Saves one change: a practice value or one point value. The confirmation names it, and «Rückgängig» puts the
	 * previous details back.
	 */
	save(change: Partial<TariffSettingsInput>, label: string) {
		const current = this.resource.data;
		const api = this.#workspace.api.physioTariffSettings;
		const before: TariffSettingsInput = {
			canton: current?.canton ?? null,
			gln: current?.gln ?? '',
			zsr: current?.zsr ?? '',
			pointValues: current?.pointValues ?? [],
		};
		const input = { ...before, ...change };
		return this.#workspace.run(() => (current ? api.update(current.id, current.revision, input) : api.create(input)), {
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async () => {
				const latest = this.resource.data;
				if (latest) await api.update(latest.id, latest.revision, before);
			},
		});
	}
}
