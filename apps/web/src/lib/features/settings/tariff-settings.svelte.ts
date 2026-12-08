import { fieldMode } from '@clinks/domain/field-mode';
import type { PointValue, PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

export type TariffSettingsInput = Pick<PhysioTariffSettings, 'canton' | 'gln' | 'zsr'> & { pointValues: PointValue[] };

/** Settings › Tarifkatalog: one row per workspace, created on the first save. */
export class TariffSettings {
	readonly resource: Resource<PhysioTariffSettings | null>;
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['physioTariffSettings'], async () => {
			const rows = await workspace.api.physioTariffSettings.list();
			return rows[0] ?? null;
		});
	}

	/** The practice's tariff details edit with `settings.manage` and show as text without it. */
	get mode() {
		return fieldMode(this.#workspace.session, 'settings.manage');
	}

	save(input: TariffSettingsInput) {
		const current = this.resource.data;
		const api = this.#workspace.api.physioTariffSettings;
		return this.#workspace.run(() => (current ? api.update(current.id, current.revision, input) : api.create(input)), {
			success: 'ui.ws.tariff_settings.saved',
		});
	}
}
