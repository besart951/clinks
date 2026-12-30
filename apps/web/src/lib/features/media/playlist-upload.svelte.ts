import { newId } from '@clinks/domain/ids';
import { mediaUploadInput, type MediaUploadView } from '@clinks/contracts/media-uploads';
import type { MediaUploadRepository } from '../../data/media/upload.ts';
import type { EditorialDetails } from '@clinks/contracts/media-editorial';

interface UploadTarget {
	readonly draft: Pick<EditorialDetails, 'language'>;
	readonly uploads: Pick<Map<string, PlaylistUpload>, 'set'>;
	add(mediaVersionId: string, pendingTitle: string): string;
}

export class PlaylistUpload {
	state = $state<'uploading' | 'processing' | 'failed' | 'ready'>('uploading');
	percent = $state(0);
	error = $state('');
	private controller = new AbortController();
	private retryProcessing = false;
	private file?: File;
	constructor(
		readonly target: UploadTarget,
		readonly id: string,
		readonly entryId: string,
		readonly title: string,
	) {}
	cancel() {
		this.controller.abort();
		this.file = undefined;
	}
	async run(
		service: Pick<MediaUploadRepository, 'get' | 'send' | 'retry'>,
		file: File | undefined,
		refresh: () => Promise<void>,
		invalid: string,
	) {
		this.error = '';
		const signal = this.controller.signal;
		if (file) this.file = file;
		try {
			let job: MediaUploadView;
			if (this.retryProcessing) {
				this.state = 'processing';
				job = await service.retry(this.id);
				this.retryProcessing = false;
			} else if (this.file) {
				const source = this.file;
				const parsed = mediaUploadInput.safeParse({
					id: this.id,
					title: this.title,
					mime: source.type,
					language: this.target.draft.language,
					sizeBytes: source.size,
				});
				if (!parsed.success) throw Error(invalid);
				this.state = 'uploading';
				job = await service.send(
					parsed.data,
					source,
					(n, total) => (this.percent = Math.round((n * 100) / total)),
					signal,
				);
			} else job = await service.get(this.id);
			while (!signal.aborted && (job.status === 'queued' || job.status === 'processing')) {
				this.state = 'processing';
				await new Promise((resolve) => setTimeout(resolve, 2200));
				signal.throwIfAborted();
				job = await service.get(this.id);
			}
			if (job.status !== 'ready') {
				this.retryProcessing = job.status === 'failed' && job.failure === 'processing';
				throw Error(invalid);
			}
			signal.throwIfAborted();
			await refresh();
			signal.throwIfAborted();
			this.file = undefined;
			this.state = 'ready';
		} catch (e) {
			if (!signal.aborted) {
				this.error = (e as Error).message;
				this.state = 'failed';
			}
		}
	}
}

export function enqueueUpload(target: UploadTarget, file: File) {
	const id = newId<string>();
	const title =
		file.name
			.replace(/\.[^.]+$/u, '')
			.trim()
			.slice(0, 240) || file.name;
	const entryId = target.add(id, title);
	return new PlaylistUpload(target, id, entryId, title);
}
