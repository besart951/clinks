import * as errorsContract from '@clinks/contracts/errors';
import { createRoute, OpenAPIHono, type RouteConfig } from '@hono/zod-openapi';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { z, type ZodError, type ZodType } from 'zod';
import { ApiError } from '../errors.ts';
import { pickLocale, translate } from '../i18n.ts';
import type { AccessClaims } from '../tokens.ts';

export type Env = { Variables: { claims: AccessClaims } };
export type Router = OpenAPIHono<Env>;
export const done = { 204: { description: 'Done' } };
export const idParams = z.object({ id: z.uuid() });

/** A route with the error responses every route can give; `secured` routes also need a bearer token. */
export function route<const R extends RouteConfig>(config: R, secured = false) {
	const errors = {
		400: json(errorsContract.errorResponse, 'Validation failed'),
		...(secured
			? {
					401: json(errorsContract.errorResponse, 'Not signed in'),
					403: json(errorsContract.errorResponse, 'Not allowed'),
				}
			: {}),
	};
	return createRoute({
		...config,
		responses: { ...config.responses, ...errors },
		security: secured ? [{ bearer: [] }] : [],
	});
}

export function validationHook(result: { success: boolean; error?: ZodError }) {
	if (!result.success && result.error) raiseValidation(result.error);
}

export function json<T extends ZodType>(schema: T, description = 'OK') {
	return { content: { 'application/json': { schema } }, description };
}

export function body<T extends ZodType>(schema: T) {
	return { body: { content: { 'application/json': { schema } }, required: true } };
}

export function empty() {
	return { description: 'No content' };
}

export function errorBody(
	locale: ReturnType<typeof pickLocale>,
	key: ProductTranslationKey,
	fields: { [field: string]: ProductTranslationKey } = {},
): errorsContract.ErrorResponse {
	const localized = Object.fromEntries(
		Object.entries(fields).map(([field, fieldKey]) => [field, translate(locale, fieldKey)]),
	);
	return {
		error: {
			code: key,
			message: translate(locale, key),
			...(Object.keys(localized).length ? { fields: localized } : {}),
		},
	};
}

/** Maps Zod issues to the catalog's field messages. */
function raiseValidation(error: ZodError): never {
	const fields: { [field: string]: ProductTranslationKey } = {};
	for (const issue of error.issues) {
		const field = issue.path.join('.') || 'body';
		if (fields[field]) continue;
		fields[field] =
			field === 'email'
				? 'error.ws.invalid_email'
				: field.toLowerCase().includes('password') && issue.code === 'too_small'
					? 'error.ws.password_too_short'
					: field === 'code'
						? 'error.ws.invalid_code'
						: 'error.ws.required';
	}
	throw new ApiError(400, 'error.validation', fields);
}
