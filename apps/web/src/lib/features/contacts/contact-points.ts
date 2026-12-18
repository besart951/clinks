import { partyContactPointSchema } from '@clinks/contracts/schemas';
import type { ContactPointId } from '@clinks/domain/ids';
import {
	contactPointChannels,
	contactPointContexts,
	type ContactPointChannel,
	type ContactPointContext,
	type PartyContactPoint,
} from '@clinks/domain/party-contact-points';
import type { PartyView } from '../../data/parties.ts';
import { defaultContext } from '../../data/party-writes.ts';
import { validationError } from '../../data/repository.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { employerName } from './contact-employments.ts';
import { EntryEditor, type EntryFields } from './entry-editor.svelte.ts';
import {
	entryRows,
	makeMainEntry,
	moveEntry,
	removeEntry,
	scopeMates,
	takesMain,
	type EntryRow,
} from './main-entry.ts';

/** The name of each channel; a new channel does not compile without one. */
export const channelLabels = {
	email: 'ui.ws.contact_channel.email',
	phone: 'ui.ws.contact_channel.phone',
	mobile: 'ui.ws.contact_channel.mobile',
	fax: 'ui.ws.contact_channel.fax',
	website: 'ui.ws.contact_channel.website',
} as const satisfies Record<ContactPointChannel, string>;

/** The input each channel is typed into, which decides the keyboard a phone shows. */
export const channelInputTypes = {
	email: 'email',
	phone: 'tel',
	mobile: 'tel',
	fax: 'tel',
	website: 'url',
} as const satisfies Record<ContactPointChannel, 'email' | 'tel' | 'url'>;

/** What a contact point is used for. */
export const pointContextLabels = {
	private: 'ui.ws.entry_context.private',
	business: 'ui.ws.entry_context.business',
	emergency: 'ui.ws.entry_context.emergency',
	billing: 'ui.ws.entry_context.billing',
	care: 'ui.ws.entry_context.care',
} as const satisfies Record<ContactPointContext, string>;

/** What the form of a contact point edits; an existing one keeps its channel. */
export type ContactPointDraft = {
	channel: ContactPointChannel;
	context: ContactPointContext;
	value: string;
	label?: string;
	employmentId?: PartyContactPoint['employmentId'];
};

export type ContactPointRow = EntryRow<PartyContactPoint>;

type Scoped = Pick<PartyContactPoint, 'channel' | 'context' | 'employmentId'>;

/** One main entry per channel, context and work relationship, as the database keeps it. */
function scopeOf(point: Scoped): string {
	return `${point.channel}|${point.context}|${point.employmentId ?? ''}`;
}

/** Every contact point of a party: by channel and context, the main entry of each first. */
export function contactPointRows(contact: PartyView, parties: readonly PartyView[]): ContactPointRow[] {
	const order = (point: PartyContactPoint) =>
		contactPointChannels.indexOf(point.channel) * 100 +
		contactPointContexts.indexOf(point.context) * 2 +
		(point.isPrimary ? 0 : 1);
	return entryRows(contact.aggregate.contactPoints, scopeOf, (id) => employerName(contact, parties, id)).sort(
		(left, right) => order(left.entry) - order(right.entry) || left.entry.id.localeCompare(right.entry.id),
	);
}

/**
 * Where a value leads when it is followed: a call or the website. An e-mail is written through `MailLink`, and a
 * website that is no web address gets no link.
 */
export function contactPointHref(point: Pick<PartyContactPoint, 'channel' | 'value'>): string | null {
	const value = point.value.trim();
	if (point.channel === 'phone' || point.channel === 'mobile') return `tel:${value.replace(/\s+/g, '')}`;
	if (point.channel !== 'website') return null;
	const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
	return URL.canParse(url) ? url : null;
}

/** All contact points of a party: the list, the form for one of them, removing one and choosing the main one. */
export class ContactPointsModel {
	readonly editor: EntryEditor<ContactPointId, ContactPointDraft>;
	#workspace: Workspace;
	#contact: () => PartyView;
	#parties: () => readonly PartyView[];

	constructor(workspace: Workspace, contact: () => PartyView, parties: () => readonly PartyView[]) {
		this.#workspace = workspace;
		this.#contact = contact;
		this.#parties = parties;
		this.editor = new EntryEditor<ContactPointId, ContactPointDraft>({
			blank: () => ({ channel: 'email', context: defaultContext(contact().party.kind), value: '' }),
			check: (draft) => this.#check(draft),
			save: (draft, id) => this.#save(draft, id),
		});
	}

	get rows(): ContactPointRow[] {
		return contactPointRows(this.#contact(), this.#parties());
	}

	valueError(point: PartyContactPoint, value: string) {
		return this.#check({ ...point, value }).value ?? null;
	}
	saveValue(point: PartyContactPoint, value: string) {
		return this.#save({ ...point, value }, point.id);
	}
	edit(point: PartyContactPoint) {
		this.editor.edit(point.id, {
			channel: point.channel,
			context: point.context,
			value: point.value,
			label: point.label,
			employmentId: point.employmentId,
		});
	}

	remove(point: PartyContactPoint) {
		return removeEntry(
			this.#workspace,
			this.#workspace.api.partyContactPoints,
			point,
			scopeOf,
			'ui.ws.contact_point.removed',
		);
	}

	makeMain(point: PartyContactPoint) {
		const mates = scopeMates(this.#points, scopeOf, scopeOf(point), point.id);
		return makeMainEntry(this.#workspace, this.#workspace.api.partyContactPoints, point, mates);
	}

	get #points(): readonly PartyContactPoint[] {
		return this.#contact().aggregate.contactPoints;
	}

	#record(draft: ContactPointDraft) {
		return {
			partyId: this.#contact().id,
			channel: draft.channel,
			context: draft.context,
			employmentId: draft.employmentId ?? null,
			value: draft.value.trim(),
			label: draft.label?.trim() ?? '',
		};
	}

	#check(draft: ContactPointDraft): EntryFields {
		const t = (key: string) => this.#workspace.t(key);
		if (!draft.value.trim()) return { value: t('ui.ws.inline.required') };
		return validationError(partyContactPointSchema, { ...this.#record(draft), isPrimary: false }, t)?.fields ?? {};
	}

	#save(draft: ContactPointDraft, id: ContactPointId | null): Promise<unknown> {
		const workspace = this.#workspace;
		const api = workspace.api.partyContactPoints;
		const record = this.#record(draft);
		const mates = scopeMates(this.#points, scopeOf, scopeOf(record), id ?? undefined);
		if (id === null)
			return workspace.run(() => api.create({ ...record, isPrimary: takesMain(mates) }), {
				success: 'ui.ws.contact_point.added',
			});
		const current = this.#points.find((point) => point.id === id);
		if (!current) return Promise.resolve(undefined);
		// In another context the entry joins other entries: it is their main one only when they have none.
		const moved = scopeOf(record) !== scopeOf(current);
		const patch = {
			...(record.value !== current.value ? { value: record.value } : {}),
			...(record.label !== current.label ? { label: record.label } : {}),
			...(moved ? { context: record.context, employmentId: record.employmentId } : {}),
			...(moved && takesMain(mates) !== current.isPrimary ? { isPrimary: takesMain(mates) } : {}),
		};
		if (Object.keys(patch).length === 0) return Promise.resolve(current);
		if (moved) return moveEntry(workspace, api, current, patch, scopeOf, workspace.t(channelLabels[current.channel]));
		return workspace.patch(api, current, patch, workspace.t(channelLabels[current.channel]));
	}
}
