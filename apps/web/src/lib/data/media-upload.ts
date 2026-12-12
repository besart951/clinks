import { partBytes, type MediaUploadInput, type MediaUploadView } from '@clinks/contracts/media-uploads';
import type { MediaScope } from '@clinks/domain/media';
import type { ApiClient } from './api-client.ts';

export type RecentMediaUpload = MediaUploadView & Pick<MediaUploadInput, 'title' | 'language' | 'mime'>;
export class MediaUploads {
	readonly client: ApiClient;
	readonly base: string;
	constructor(client: ApiClient, scope: MediaScope) {
		this.client = client;
		this.base = '/media/' + scope + '/uploads';
	}
	recent() {
		return this.client.request<RecentMediaUpload[]>('GET', this.base);
	}
	get(id: string) {
		return this.client.request<MediaUploadView>('GET', this.base + '/' + id);
	}
	retry(id: string) {
		return this.client.request<MediaUploadView>('POST', this.base + '/' + id + '/retry');
	}
	async send(
		input: MediaUploadInput,
		file: File,
		onProgress: (completed: number, total: number) => void,
		signal: AbortSignal,
	) {
		if (file.size !== input.sizeBytes) throw this.client.localError('error.validation');
		const opened = await this.client.request<MediaUploadView>('POST', this.base, input);
		if (opened.status !== 'uploading') return opened;
		const parts = new Map(opened.receivedParts.map((p) => [p.n, p.checksum]));
		const base = this.base + '/' + opened.id;
		const total = Math.ceil(file.size / partBytes);
		for (let n = 1; n <= total; n++) {
			signal.throwIfAborted();
			const part = file.slice((n - 1) * partBytes, n * partBytes);
			const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await part.arrayBuffer()));
			const checksum = btoa(String.fromCharCode(...digest));
			if (parts.has(n)) {
				if (parts.get(n) !== checksum) throw this.client.localError('error.media.file_mismatch');
			} else {
				const { url } = await this.client.request<{ url: string | null }>('POST', base + '/parts/' + n, { checksum });
				if (url === null) {
					await this.client.request('PUT', base + '/parts/' + n, part.slice(0, part.size, 'application/octet-stream'));
				} else {
					const response = await fetch(url, {
						method: 'PUT',
						headers: { 'x-amz-checksum-sha256': checksum },
						body: part,
						credentials: 'omit',
						referrerPolicy: 'no-referrer',
						signal,
					});
					if (!response.ok) throw this.client.localError('error.ws.unavailable');
				}
			}
			onProgress(n, total);
		}
		signal.throwIfAborted();
		return this.client.request<MediaUploadView>('POST', base + '/finish');
	}
}
