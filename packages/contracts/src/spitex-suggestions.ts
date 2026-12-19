import { z } from 'zod';

const revision = z.int().positive();
const person = z.strictObject({ userId: z.uuid(), windowRevisions: z.array(revision).min(1) });
export const suggestionList = z.object({
	revision,
	timeZone: z.string(),
	reserve: z.boolean(),
	people: z.array(person.extend({ planned: z.int().nonnegative() })),
});
export const assignSuggestionInput = person.extend({ revision });
export const assignedVisit = z.object({ revision });
export type SuggestionList = z.infer<typeof suggestionList>;
export type AssignSuggestion = z.infer<typeof assignSuggestionInput>;
