import type { Workspace } from '../../workspace-context.ts';
import { uploadDocument, type DocumentUpload } from './upload.ts';
import { ScanSession, type PageRenderer } from './scan-session.svelte.ts';

type ScanContext = DocumentUpload &
	Pick<Workspace, 'run' | 't'> & {
		readonly i18n: Pick<Workspace['i18n'], 'date' | 'time'>;
	};

export function scanSession(workspace: ScanContext, render: PageRenderer) {
	const now = new Date().toISOString();
	const name = workspace.t('ui.ws.documents.scan_name', {
		date: workspace.i18n.date(now),
		time: workspace.i18n.time(now),
	});
	return new ScanSession(
		name,
		render,
		async (file, folderId) =>
			!!(await workspace.run(() => uploadDocument(workspace, file, { folderId }), {
				success: 'ui.ws.documents.uploaded',
				successParams: { name: file.name },
			})),
	);
}
