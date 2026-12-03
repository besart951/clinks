import { type MediaScope } from '@clinks/domain/media';
import {
	type EditorialKind,
	type EditorialDetails,
	type EditorialRecord,
	type EditorialIndex,
} from '@clinks/contracts/media-editorial';
import type { ApiClient } from './api-client.ts';
export interface MediaEditorialRepository {
	get(scope: MediaScope, kind: EditorialKind, id: string): Promise<EditorialRecord>;
	list(scope: MediaScope): Promise<EditorialIndex>;
	save(
		scope: MediaScope,
		kind: EditorialKind,
		id: string,
		revision: number,
		draft: EditorialDetails,
	): Promise<EditorialRecord>;
	publish(scope: MediaScope, kind: EditorialKind, id: string, revision: number): Promise<EditorialRecord>;
	block(
		scope: MediaScope,
		kind: EditorialKind,
		id: string,
		revision: number,
		blocked: boolean,
	): Promise<EditorialRecord>;
	affected(
		scope: MediaScope,
		kind: EditorialKind,
		id: string,
	): Promise<{
		count: number;
		offers: number;
		paid: number;
		links: { planId: string; recipientId: string; through: string }[];
	}>;
}
const base = (scope: MediaScope) => '/media/' + scope + '/editorial';
const item = (scope: MediaScope, kind: EditorialKind, id: string) => base(scope) + '/' + kind + '/' + id;
export function remoteMediaEditorial(api: ApiClient): MediaEditorialRepository {
	return {
		get: (s, k, id) => api.request('GET', item(s, k, id)),
		list: (s) => api.request('GET', base(s)),
		save: (s, k, id, revision, draft) => api.request('PUT', item(s, k, id), { revision, draft }),
		publish: (s, k, id, revision) => api.request('POST', item(s, k, id) + '/publish', { revision }),
		block: (s, k, id, revision, blocked) => api.request('PUT', item(s, k, id) + '/blocked', { revision, blocked }),
		affected: (s, k, id) => api.request('GET', item(s, k, id) + '/affected-plans'),
	};
}
