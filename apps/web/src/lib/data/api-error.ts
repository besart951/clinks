export type ErrorCode =
	| 'validation'
	| 'not_found'
	| 'conflict'
	| 'unauthorized'
	| 'forbidden'
	| 'locked'
	| 'rate_limited'
	| 'offline'
	| 'storage_full'
	| 'internal';

/** What every backend throws: a code the app branches on and a message that is already localized. */
export class ApiError extends Error {
	readonly code: ErrorCode;
	readonly serverCode?: string;
	readonly fields: { [field: string]: string };

	constructor(code: ErrorCode, message: string, fields: { [field: string]: string } = {}, serverCode?: string) {
		super(message);
		this.name = 'ApiError';
		this.code = code;
		this.serverCode = serverCode;
		this.fields = fields;
	}
}
