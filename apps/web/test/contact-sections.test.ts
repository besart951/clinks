import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { ContactSections } from '../src/lib/features/contacts/contact-sections.svelte.ts';
import { EntryEditor } from '../src/lib/features/contacts/entry-editor.svelte.ts';

function sections() {
	const events: string[] = [];
	const model = new ContactSections({
		open: (id) => events.push('open ' + id),
		hidden: () => events.push('hidden'),
	});
	return { model, events };
}

describe('ContactSections', () => {
	it('hides an empty section and shows a filled one', () => {
		const { model } = sections();
		assert.equal(model.shows('addresses', 0), false);
		assert.equal(model.shows('addresses', 1), true);
		assert.equal(model.revealOf('addresses'), undefined);
	});

	it('opens a section from the menu and hides it again when its form is cancelled', () => {
		const { model, events } = sections();
		model.reveal('links');
		assert.equal(model.shows('links', 0), true);
		assert.deepEqual(events, ['open contact.links']);
		model.revealOf('links')!.done(false);
		assert.equal(model.shows('links', 0), false);
		assert.deepEqual(events, ['open contact.links', 'hidden']);
	});

	it('keeps a section shown once its first entry was saved', () => {
		const { model, events } = sections();
		model.reveal('notes');
		model.revealOf('notes')!.done(true);
		assert.equal(model.shows('notes', 0), true);
		assert.deepEqual(events, ['open contact.notes']);
	});
});

describe('EntryEditor.addOnce', () => {
	it('reports once whether the form closed with a saved entry', async () => {
		const closed: boolean[] = [];
		const editor = new EntryEditor<string, { value: string }>({
			blank: () => ({ value: '' }),
			check: () => ({}),
			save: async () => 'saved',
		});
		editor.addOnce((saved) => closed.push(saved));
		assert.equal(editor.target, 'new');
		assert.equal(await editor.submit(), true);
		editor.add();
		editor.close();
		assert.deepEqual(closed, [true]);
	});
});
