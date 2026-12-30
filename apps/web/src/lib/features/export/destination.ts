import type { FileStore } from '../../platform/types.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';

export interface ExportHost extends ScopedSource {
	readonly platform: { readonly files: Pick<FileStore, 'save'> };
}

/** Bind a download to its initiating user and tenant before loading data or rendering files. */
export function exportDestination(host: ExportHost) {
	const scope = sessionScope(host);
	return {
		check: scope.check,
		save(content: Blob, name: string) {
			scope.check();
			host.platform.files.save(content, name);
		},
	};
}
