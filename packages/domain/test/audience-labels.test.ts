import { expect, it } from 'vitest';
import { availableAudience, campaignLabelProblem, formLabelProblem } from '../src/mail/audience-labels.ts';
import { indexLabels } from '../src/contacts/contact-labels.ts';
import type { LabelId, LabelGroupId } from '../src/shared/ids.ts';

const region = 'region' as LabelGroupId;
const practice = 'practice' as LabelGroupId;
const options = indexLabels(
	['bern', 'biel', 'old', 'patient'].map((name) => ({
		id: name as LabelId,
		groupId: name === 'patient' ? practice : region,
		archived: name === 'old',
	})),
	[
		{ id: region, multiple: false, role: null, archived: false },
		{ id: practice, multiple: true, role: 'patient', archived: false },
	],
);

it('distinguishes the choices of a signup form from the alternatives of an audience filter', () => {
	const choices = ['bern', 'biel'];
	expect(formLabelProblem(choices, options)).toBe('single');
	expect(formLabelProblem(['bern', 'bern'], options)).toBeNull();
	expect(formLabelProblem(['old'], options)).toBe('unknown');
	expect(campaignLabelProblem(choices, options)).toBeNull();
	expect(availableAudience(choices, options)).toBe(true);
});
it('retains an archived campaign selection and refuses hidden or clinical targets when sending', () => {
	expect(campaignLabelProblem(['old'], options)).toBe('archived');
	expect(campaignLabelProblem(['old'], options, ['old'])).toBeNull();
	expect(availableAudience(['old'], options)).toBe(true);
	expect(availableAudience([], options)).toBe(false);
	expect(availableAudience(['unknown'], options)).toBe(false);
	expect(formLabelProblem(['patient'], options)).toBe('role');
	expect(campaignLabelProblem(['patient'], options, ['patient'])).toBe('role');
	expect(availableAudience(['patient'], options)).toBe(false);
});
