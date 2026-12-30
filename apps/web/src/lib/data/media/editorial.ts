import { type MediaScope } from '@clinks/domain/media';
import {
	type EditorialKind,
	type EditorialDetails,
	type EditorialRecord,
	type EditorialIndex,
} from '@clinks/contracts/media-editorial';
import type { MediaSession } from './playback.ts';
import type { ApiRequests, AccessTokens } from '../http.ts';
export interface MediaEditorialRepository {
	preview(scope: MediaScope, id: string): MediaSession;
	examples?(): Promise<void>;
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
export function remoteMediaEditorial(api: ApiRequests & AccessTokens): MediaEditorialRepository {
	return {
		preview: (scope, id) => ({
			url: import.meta.env.VITE_API_URL?.replace(/\/$/u, '') + base(scope) + '/preview/' + id + '/index.m3u8',
			expires: Infinity,
			demo: false,
			authorize: () => api.accessToken(),
		}),
		get: (s, k, id) => api.request('GET', item(s, k, id)),
		list: (s) => api.request('GET', base(s)),
		save: (s, k, id, revision, draft) => api.request('PUT', item(s, k, id), { revision, draft }),
		publish: (s, k, id, revision) => api.request('POST', item(s, k, id) + '/publish', { revision }),
		block: (s, k, id, revision, blocked) => api.request('PUT', item(s, k, id) + '/blocked', { revision, blocked }),
		affected: (s, k, id) => api.request('GET', item(s, k, id) + '/affected-plans'),
	};
}
