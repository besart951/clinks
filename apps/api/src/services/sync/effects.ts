import type { LabelId } from '@clinks/domain/ids';
import type { Services, WithConfig } from '../context.ts';
import type { InvoiceArchiver } from '../finance/invoice-archive.ts';
import { storeDocument } from '../documents/sync-upload.ts';
import { appointmentHooks, visitNeedHooks } from './appointments.ts';
import { invoiceHooks } from './billing.ts';
import { checkLabels, checkCampaignLabels } from './labels.ts';
import { demoteConflictingPrimaries, syncClientStatus, syncDisplayName } from './parties.ts';
import type { TableHooks, RowHooks } from './row-hooks.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'stores'> & WithConfig<'WEB_ORIGIN'>;

/** Tables without extra effects use the common validation, planning, persistence and audit path. */
export function rowEffects(services: Dependencies, archive: Pick<InvoiceArchiver, 'issue'>): TableHooks {
	const primary = (table: 'party_contact_points' | 'party_addresses' | 'party_employments'): RowHooks => ({
		prepare: ({ tx, id }, { merged }) => demoteConflictingPrimaries(tx, table, id, merged, services.now()),
	});
	const profile = (table: 'party_people' | 'party_organizations'): RowHooks => ({
		async prepare({ tx }, { merged }) {
			return { afterSave: () => syncDisplayName(tx, table, merged, services.now()) };
		},
	});
	const clientStatus = (table: 'party_roles' | 'client_facets'): RowHooks => ({
		async prepare({ tx, id }, { merged }) {
			return { afterSave: () => syncClientStatus(tx, table, id, merged, services.now()) };
		},
	});
	return {
		appointments: appointmentHooks(services),
		spitex_visit_needs: visitNeedHooks(services),
		invoices: invoiceHooks(archive),
		documents: {
			async prepare({ tx, scope, id }, { fields, merged, stored }) {
				if (fields.dataUrl === undefined && fields.size === undefined && fields.mimeType === undefined) return;
				const content = {
					name: String(merged.name),
					mimeType: String(merged.mimeType),
					size: Number(merged.size),
					dataUrl: String(merged.dataUrl),
				};
				return { values: await storeDocument(tx, services.stores, scope, id, content, stored) };
			},
		},
		parties: {
			async prepare({ tx, id }, { fields, stored }) {
				if (Array.isArray(fields.labels))
					await checkLabels(tx, id, (stored?.labels ?? []) as LabelId[], fields.labels as LabelId[]);
			},
		},
		campaigns: {
			async prepare({ tx }, { fields, stored }) {
				if (Array.isArray(fields.audienceLabels))
					await checkCampaignLabels(
						tx,
						(stored?.audienceLabels ?? []) as LabelId[],
						fields.audienceLabels as LabelId[],
					);
			},
		},
		party_contact_points: primary('party_contact_points'),
		party_addresses: primary('party_addresses'),
		party_employments: primary('party_employments'),
		party_people: profile('party_people'),
		party_organizations: profile('party_organizations'),
		party_roles: clientStatus('party_roles'),
		client_facets: clientStatus('client_facets'),
	};
}
