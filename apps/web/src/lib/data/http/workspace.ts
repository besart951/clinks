import type { ApiRequests, Downloads, AccessTokens, LocalErrors } from '../http.ts';
import type { WorkspaceTransition } from '../workspace-transition.ts';

type Operations = ApiRequests & Downloads & AccessTokens & LocalErrors;

/** Account switches use the underlying client. Feature requests only run for a settled workspace. */
export function workspaceRequests(client: Operations, transition: Pick<WorkspaceTransition, 'capture'>): Operations {
	return {
		localError: (key) => client.localError(key),
		accessToken: () => transition.capture().read(() => client.accessToken()),
		download: (path) => transition.capture().read(() => client.download(path)),
		request: <T>(method: Parameters<ApiRequests['request']>[0], path: string, body?: unknown, signal?: AbortSignal) =>
			transition.capture().read(() => client.request<T>(method, path, body, signal)),
	};
}
