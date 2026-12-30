import { isContactLanguage } from '@clinks/domain/contacts';
import type { PartyView } from '../../data/parties/directory.ts';
import { partyFormOf, type PartyFormValue } from '../../data/parties/form.ts';

/**
 * The fields a merge decides one by one. Everything else is united by the server: e-mail addresses, phone numbers,
 * addresses, roles, labels and relationships of both stay, and the notes are joined.
 */
export const mergeFields = ['firstName', 'lastName', 'organizationName', 'birthday', 'language'] as const;
export type MergeField = (typeof mergeFields)[number];
export type MergeValues = Record<MergeField, string>;

/** A party's value of one field, as text (empty when not set). */
export function mergeValue(view: PartyView, field: MergeField): string {
	return partyFormOf(view)[field] ?? '';
}

function blankMerge(): MergeValues {
	return { firstName: '', lastName: '', organizationName: '', birthday: '', language: '' };
}

/**
 * Merging contacts field by field: the kept contact on the left, another one on the right (one at a time when more
 * are merged) and the result in the middle, where values are taken from either side or typed.
 */
export class ContactMergeModel {
	contacts = $state.raw<PartyView[]>([]);
	keptId = $state('');
	otherId = $state('');
	values = $state<MergeValues>(blankMerge());

	get kept(): PartyView | undefined {
		return this.contacts.find((contact) => contact.id === this.keptId);
	}

	/** The one shown on the right. */
	get other(): PartyView | undefined {
		return this.contacts.find((contact) => contact.id === this.otherId);
	}

	/** Everyone merged into the kept contact. */
	get others(): PartyView[] {
		return this.contacts.filter((contact) => contact.id !== this.keptId);
	}

	/** The rows worth showing: fields that any of the contacts has. */
	get fields(): MergeField[] {
		return mergeFields.filter((field) => this.contacts.some((contact) => mergeValue(contact, field).trim()));
	}

	/** How many fields still differ between the two sides. */
	get conflicts(): number {
		const [kept, other] = [this.kept, this.other];
		if (!kept || !other) return 0;
		return this.fields.filter((field) => {
			const [left, right] = [mergeValue(kept, field).trim(), mergeValue(other, field).trim()];
			return left !== '' && right !== '' && left !== right;
		}).length;
	}

	/** Only persons merge with persons and organisations with organisations. */
	static mergeable(contacts: readonly PartyView[]): boolean {
		return contacts.length > 1 && contacts.every((contact) => contact.party.kind === contacts[0].party.kind);
	}

	start(contacts: PartyView[]) {
		this.contacts = contacts;
		this.keptId = contacts[0]?.id ?? '';
		this.otherId = contacts[1]?.id ?? '';
		this.#reset();
	}

	/** The right one is kept instead; the result starts again from it. */
	swap() {
		[this.keptId, this.otherId] = [this.otherId, this.keptId];
		this.#reset();
	}

	take(field: MergeField, from: PartyView) {
		this.values[field] = mergeValue(from, field);
	}

	/** Both sides hold the same (or nothing): nothing to decide, the row is greyed. */
	same(field: MergeField): boolean {
		const [kept, other] = [this.kept, this.other];
		return !!kept && !!other && mergeValue(kept, field).trim() === mergeValue(other, field).trim();
	}

	/** The middle already holds this side's value. */
	taken(field: MergeField, from: PartyView): boolean {
		return this.values[field].trim() === mergeValue(from, field).trim();
	}

	/** The kept contact's form with the decided values, saved on it once the others are merged in. */
	decided(): PartyFormValue | null {
		const kept = this.kept;
		if (!kept) return null;
		const values = $state.snapshot(this.values);
		const form = partyFormOf(kept);
		return {
			...form,
			firstName: values.firstName,
			lastName: values.lastName,
			organizationName: values.organizationName,
			birthday: values.birthday || null,
			language: isContactLanguage(values.language) ? values.language : null,
		};
	}

	/** The kept contact's values, its empty fields filled from the others in order. */
	#reset() {
		const kept = this.kept;
		if (!kept) return;
		const values = blankMerge();
		for (const field of mergeFields)
			values[field] = [kept, ...this.others].map((contact) => mergeValue(contact, field).trim()).find(Boolean) ?? '';
		this.values = values;
	}
}
