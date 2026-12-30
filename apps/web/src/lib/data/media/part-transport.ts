import type { SignedPartWriter } from './upload.ts';

/** Presigned storage URLs carry their own authorization. Never attach the workspace session. */
export const sendSignedPart: SignedPartWriter = async (url, part, checksum, signal) => {
	const response = await fetch(url, {
		method: 'PUT',
		headers: { 'x-amz-checksum-sha256': checksum },
		body: part,
		credentials: 'omit',
		referrerPolicy: 'no-referrer',
		signal,
	});
	return response.ok;
};
