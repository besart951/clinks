import type { MediaScope } from '@clinks/domain/media';
import type { EditorialKind } from '@clinks/contracts/media-editorial';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { changeEditorial } from './editorial.ts';
import { previewSource } from './editorial-preview.ts';
import { readEditorialIndex } from './editorial-index.ts';
import { editorialScope } from './editorial-scope.ts';
import { withdrawalImpact } from './editorial-impact.ts';
import { noEditorialRecord, readDraft } from './editorial-reads.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mediaPostgres' | 'mediaStorage'>;

export function editorialDesk(services: Dependencies) {
	return {
		preview: previewSource.bind(null, services),
		change: changeEditorial.bind(null, services),
		draft(claims: AccessClaims, scope: MediaScope, kind: EditorialKind, id: string) {
			return editorialScope(services, claims, scope, 'read', async (tx, actor) => {
				const record = await readDraft(tx, actor.tenantId, scope, kind, id);
				if (!record) throw noEditorialRecord();
				return record;
			});
		},
		index(claims: AccessClaims, scope: MediaScope) {
			return editorialScope(services, claims, scope, 'read', (tx, actor) =>
				readEditorialIndex(tx, actor.tenantId, scope),
			);
		},
		impact(claims: AccessClaims, scope: MediaScope, kind: EditorialKind, id: string) {
			return editorialScope(services, claims, scope, 'publish', async (tx, actor) => {
				if (!(await readDraft(tx, actor.tenantId, scope, kind, id))) throw noEditorialRecord();
				return withdrawalImpact(tx, actor, scope, kind, id);
			});
		},
	};
}
