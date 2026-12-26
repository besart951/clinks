import { expect, it } from 'vitest';
import { entryText, identifyEntries, newEditorialDraft } from '@clinks/contracts/media-editorial';
import { newId } from '@clinks/domain/ids';
it('keeps independent instructions for repeated clips and inherits missing fields', () => {
	const video = {
		...newEditorialDraft('Rücken'),
		instructions: 'Langsam',
		translations: { fr: { title: 'Dos', instructions: 'Doucement', fields: {} } },
	};
	const draft = newEditorialDraft('Plan');
	const entry = { mediaVersionId: newId<string>(), pauseSeconds: 15, repetitions: 2 };
	draft.entries = [{ ...entry, texts: { fr: { title: '', instructions: 'Lentement' } } }, { ...entry }];
	expect(identifyEntries(draft, () => newId<string>())).toBe(true);
	const [first, second] = draft.entries;
	expect(first!.entryId).not.toEqual(second!.entryId);
	draft.entries.reverse();
	expect(entryText(video, draft.entries[1]).translations?.fr).toEqual({ title: 'Dos', instructions: 'Lentement' });
	expect(entryText(video, draft.entries[0]).translations?.fr?.instructions).toBe('Doucement');
	expect(identifyEntries({ ...draft, entries: [first!, first!] }, () => newId<string>())).toBe(false);
});
