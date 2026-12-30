import { browserStorage } from '../../platform/web-storage.ts';
import { readWorkspace } from '../../data/database.ts';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { PublicLanguage } from '../../data/public-language.ts';
import { remoteMediaViewer } from '../../data/media/viewer.ts';
import type { MediaViewerRepository } from '../../data/media/viewer-repository.ts';
export async function mediaViewerRepository(ctx: ViewerContext, lang: PublicLanguage): Promise<MediaViewerRepository> {
	const origin = import.meta.env.VITE_API_URL;
	if (!origin) {
		const storage = browserStorage();
		const { mockMediaViewer } = await import('../../demo/media/viewer.ts');
		const { demoRecordStore } = await import('../../demo/record-store.ts');
		return mockMediaViewer(ctx, lang, () => readWorkspace(storage), {
			records: demoRecordStore(storage, lang.t),
			now: Date.now,
		});
	}

	return remoteMediaViewer(origin, ctx, lang);
}
