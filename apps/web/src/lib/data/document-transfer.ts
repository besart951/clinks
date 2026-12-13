import type { ApiClient } from './api-client.ts';
import { bytesOf } from './data-url.ts';
import { ApiError } from './api-error.ts';

export type Transfer = {
	stage: 'queued' | 'direct' | 'relay' | 'confirm' | 'saved' | 'retry' | 'error';
	percent?: number;
	message?: string;
};
export type Report = (progress: Transfer) => void;

export async function checksum(bytes: Uint8Array) {
	const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
	return btoa(String.fromCharCode(...new Uint8Array(hash)));
}

/** Only a storage transport failure may use the authenticated relay. No cookies or API tokens go to S3. */
export function directPut(url: string, blob: Blob, report: Report): Promise<boolean> {
	return new Promise((resolve) => {
		const request = new XMLHttpRequest();
		request.open('PUT', url);
		request.timeout = 30000;
		request.setRequestHeader('Content-Type', blob.type);
		request.upload.onprogress = (e) =>
			report({ stage: 'direct', percent: Math.min(99, Math.floor((100 * e.loaded) / blob.size)) });
		request.onload = () => resolve(request.status >= 200 && request.status < 300);
		request.onerror = request.onabort = request.ontimeout = () => resolve(false);
		report({ stage: 'direct', percent: 0 });
		request.send(blob);
	});
}

/** The durable SQLite mutation keeps its original bytes until the metadata write is acknowledged.
 * Returning null sends that same mutation through /sync/write, which accepts one bounded inline file.
 */
export async function stageDocument(client: ApiClient, id: string, data: Record<string, unknown>, report: Report) {
	const mimeType = String(data.mime_type);
	const bytes = await bytesOf(String(data.data_url));
	const size = bytes.length;
	const result = await client.request<{ url: string | null }>('POST', '/documents/' + id + '/upload', {
		tenantId: data.tenant_id,
		name: data.name,
		size,
		mimeType,
		checksum: await checksum(bytes),
	});
	if (result.url && (await directPut(result.url, new Blob([new Uint8Array(bytes)], { type: mimeType }), report))) {
		report({ stage: 'confirm' });
		return 'version:' + id;
	}
	report({ stage: 'relay' });
	return null;
}

export async function retryTransfer<T>(work: () => Promise<T>, report: Report) {
	for (let attempt = 0; ; attempt++) {
		try {
			return await work();
		} catch (error) {
			if (attempt >= 2 || !(error instanceof ApiError) || !['offline', 'internal', 'rate_limited'].includes(error.code))
				throw error;
			report({ stage: 'retry' });
			await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** attempt));
		}
	}
}
