import { mediaPart, partCount } from '@clinks/domain/media-parts';
import { checksum } from '../file-checksum.ts';
import { repositoryScope, type RepositoryContext } from '../record-policy.ts';
import type { MediaUploadInput, MediaUploadView } from '@clinks/contracts/media-uploads';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { ApiRequests, LocalErrors } from '../http.ts';

export type RecentMediaUpload = MediaUploadView & Pick<MediaUploadInput, 'title' | 'language' | 'mime'>;

export interface MediaUploadRepository {
	recent(): Promise<RecentMediaUpload[]>;
	get(id: string): Promise<MediaUploadView>;
	retry(id: string): Promise<MediaUploadView>;
	send(
		input: MediaUploadInput,
		file: File,
		onProgress: (completed: number, total: number) => void,
		signal: AbortSignal,
	): Promise<MediaUploadView>;
}
export type MediaUploadFactory = (scope: MediaScope) => MediaUploadRepository;

export type SignedPartWriter = (url: string, part: Blob, checksum: string, signal: AbortSignal) => Promise<boolean>;

export class MediaUploads implements MediaUploadRepository {
	readonly #client: ApiRequests & LocalErrors;
	readonly #base: string;
	readonly #scope: () => ReturnType<typeof repositoryScope>;
	readonly #direct: SignedPartWriter;
	constructor(
		client: ApiRequests & LocalErrors,
		area: MediaScope,
		context: RepositoryContext,
		direct: SignedPartWriter,
	) {
		this.#client = client;
		this.#base = '/media/' + area + '/uploads';
		this.#scope = () => repositoryScope(context, mediaPermission(area, 'edit'));
		this.#direct = direct;
	}

	#requests(signal?: AbortSignal) {
		const scope = this.#scope();
		const client = this.#client;
		function check() {
			signal?.throwIfAborted();
			scope.check();
		}
		async function request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) {
			check();
			const result = await client.request<T>(method, path, body, signal);
			check();
			return result;
		}
		return { request, check };
	}

	async recent() {
		return this.#requests().request<RecentMediaUpload[]>('GET', this.#base);
	}
	async get(id: string) {
		return this.#requests().request<MediaUploadView>('GET', this.#base + '/' + id);
	}
	async retry(id: string) {
		return this.#requests().request<MediaUploadView>('POST', this.#base + '/' + id + '/retry');
	}

	async send(
		input: MediaUploadInput,
		file: File,
		onProgress: (completed: number, total: number) => void,
		signal: AbortSignal,
	) {
		signal.throwIfAborted();
		const total = partCount(file.size);
		if (!total || file.size !== input.sizeBytes) throw this.#client.localError('error.validation');
		const { request, check } = this.#requests(signal);
		const opened = await request<MediaUploadView>('POST', this.#base, input);
		if (opened.status !== 'uploading') return opened;
		const received = new Map(opened.receivedParts.map((p) => [p.n, p.checksum]));
		const base = this.#base + '/' + opened.id;
		for (let n = 1; n <= total; n++) {
			check();
			const range = mediaPart(file.size, n);
			if (!range) throw this.#client.localError('error.validation');
			const part = file.slice(range.start, range.end, 'application/octet-stream');
			const digest = await checksum(new Uint8Array(await part.arrayBuffer()));
			check();
			if (received.has(n)) {
				if (received.get(n) !== digest) throw this.#client.localError('error.media.file_mismatch');
			} else {
				const path = base + '/parts/' + n;
				const { url } = await request<{ url: string | null }>('POST', path, { checksum: digest });
				check();
				if (url === null) await request('PUT', path, part);
				else if (!(await this.#direct(url, part, digest, signal)))
					throw this.#client.localError('error.ws.unavailable');
			}
			check();
			onProgress(n, total);
		}
		return request<MediaUploadView>('POST', base + '/finish');
	}
}
