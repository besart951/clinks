import { exportDestination, type ExportHost } from '../export/destination.ts';
import type { Folder, StoredDocument } from '@clinks/domain/documents';
import type { Workspace } from '../../workspace-context.ts';
import { zipFiles } from '../export/zip.ts';

type DownloadContext = Pick<Workspace, 'run' | 't'> &
	ExportHost & {
		readonly documentFiles: Pick<Workspace['documentFiles'], 'save' | 'preview' | 'blob'>;
	};
export class DocumentDownloads {
	readonly #pictures = new Map<string, Promise<string>>();

	constructor(private readonly workspace: DownloadContext) {}

	/** Multiple files form a ZIP archive named after the selected folder. */
	async download(documents: StoredDocument[], folder?: Folder) {
		const files = this.workspace.documentFiles;
		if (documents.length === 1) return this.workspace.run(() => files.save(documents[0]));
		return this.workspace.run(async () => {
			const destination = exportDestination(this.workspace);
			const entries = await Promise.all(
				documents.map(async (document) => ({
					name: document.name,
					bytes: new Uint8Array(await (await files.blob(document)).arrayBuffer()),
					modified: new Date(document.createdAt),
				})),
			);
			const name = folder?.name ?? this.workspace.t('ui.ws.documents.all_files');
			destination.save(new Blob([zipFiles(entries)], { type: 'application/zip' }), `${name}.zip`);
		});
	}

	/** A picture of the file for tiles and the preview pane, loaded once per version. */
	picture(document: StoredDocument): Promise<string> {
		const key = document.dataUrl.startsWith('version:') ? document.dataUrl : `${document.id}:${document.revision}`;
		let picture = this.#pictures.get(key);
		if (!picture) {
			picture = document.dataUrl.startsWith('data:')
				? Promise.resolve(document.dataUrl)
				: this.workspace.documentFiles.preview(document).then((preview) => preview.dataUrl);
			picture = picture.catch((error: unknown) => {
				this.#pictures.delete(key);
				throw error;
			});
			this.#pictures.set(key, picture);
		}
		return picture;
	}
}
