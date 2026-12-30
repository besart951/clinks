import { validFacetIdentifier } from '@clinks/domain/party-facets';
import { z } from 'zod';
import { financeFacetSchema, referrerFacetSchema } from './facets.ts';

/**
 * Old records can contain two free-text identifiers. Permit correcting them independently while
 * validating every new or changed value. The original stored values are never rewritten here.
 */
export function writeValidationIssues(schema: z.ZodType, next: unknown, before?: object) {
	const result = schema.safeParse(next);
	if (result.success) return [];
	if (!before || !next || typeof next !== 'object' || (schema !== financeFacetSchema && schema !== referrerFacetSchema))
		return result.error.issues;
	return result.error.issues.filter((issue) => {
		const key = issue.path[0];
		return !(
			issue.code === 'custom' &&
			issue.path.length === 1 &&
			typeof key === 'string' &&
			Object.hasOwn(validFacetIdentifier, key) &&
			Object.hasOwn(before, key) &&
			Reflect.get(next, key) === Reflect.get(before, key)
		);
	});
}
