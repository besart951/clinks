import { type FolderId, type PartyId, type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import { searchableText } from '@clinks/domain/search-text';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add } from './context.ts';

export function seedDocuments(context: SeedContext, tenantId: TenantId, me: User, parties: Party[]) {
	const folder = (name: string, parentId: FolderId | null = null) =>
		add(context, 'folders', { tenantId, name, parentId }).id;
	const contracts = folder('Verträge');
	const forms = folder('Formulare');
	folder('Belege');
	const file = (name: string, folderId: FolderId | null, text: string, partyId?: PartyId) =>
		add(context, 'documents', {
			tenantId,
			name,
			folderId,
			mimeType: 'text/plain',
			size: text.length,
			dataUrl: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
			targets: partyId ? [{ kind: 'party', id: partyId }] : [],
			uploadedBy: me.id,
			locked: false,
			searchText: searchableText(text),
		});
	file(
		'Mietvertrag Praxis.txt',
		contracts,
		'Mietvertrag zwischen Immobilien Seeland AG und der Praxis. Laufzeit bis 2029.',
	);
	file('Anmeldeformular.txt', forms, 'Name, Vorname, Geburtsdatum, Versicherung, Hausarzt');
	file('Kostengutsprache.txt', null, 'Kostengutsprache der Versicherung für 9 Sitzungen.', parties[0].id);
}
