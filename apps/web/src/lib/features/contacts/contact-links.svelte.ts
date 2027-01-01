import type { PartyId } from '@clinks/domain/ids';
import {
	insurerPartyOf,
	organizationOnlyLinkKinds,
	partyLinkRoleFor,
	partyLinksOf,
	type PartyLink,
	type PartyLinkKind,
	type PartyLinkView,
} from '@clinks/domain/party-links';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { canSetRole } from './contact-roles.ts';

type ContactLinksContext = PartyReader &
	Pick<Workspace, 'changes' | 'run'> & {
		readonly api: {
			readonly partyLinks: Pick<Workspace['api']['partyLinks'], 'list' | 'create' | 'remove' | 'restore'>;
		};
	};

/** The label of each kind, and the reverse one («Hausärzt:in von …»); a new kind does not compile without both. */
export const linkKindLabels = {
	relative: { to: 'ui.ws.link.relative', of: 'ui.ws.link.relative_of' },
	emergency: { to: 'ui.ws.link.emergency', of: 'ui.ws.link.emergency_of' },
	gp: { to: 'ui.ws.link.gp', of: 'ui.ws.link.gp_of' },
	referrer: { to: 'ui.ws.link.referrer', of: 'ui.ws.link.referrer_of' },
	insurer: { to: 'ui.ws.link.insurer', of: 'ui.ws.link.insurer_of' },
	payer: { to: 'ui.ws.link.payer', of: 'ui.ws.link.payer_of' },
	guardian: { to: 'ui.ws.link.guardian', of: 'ui.ws.link.guardian_of' },
} as const satisfies Record<PartyLinkKind, { to: string; of: string }>;

/** A relationship with the party at its other end. */
export type LinkRow = PartyLinkView & { party: PartyView | undefined };

/** Whether a link of this kind can only point at an organisation (an insurer). */
export function organizationOnly(kind: PartyLinkKind): boolean {
	return (organizationOnlyLinkKinds as readonly PartyLinkKind[]).includes(kind);
}

/** A party's relationships both ways, with the parties at the other end; adding and removing links. */
export class ContactLinksModel {
	readonly resource: Resource<{ links: PartyLink[]; parties: PartyView[] }>;
	#workspace: ContactLinksContext;
	#partyId: PartyId;
	#roles: () => readonly PartyRole[];

	constructor(
		workspace: ContactLinksContext,
		partyId: PartyId,
		/** The party's roles, which decide the role a new link goes with. */
		roles: () => readonly PartyRole[],
	) {
		this.#workspace = workspace;
		this.#partyId = partyId;
		this.#roles = roles;
		this.resource = new Resource(workspace.changes, ['partyLinks', ...partyTableNames], async () => {
			const [links, parties] = await Promise.all([
				workspace.api.partyLinks.list((link) => link.partyId === partyId || link.linkedPartyId === partyId),
				loadPartyViews(workspace),
			]);
			return { links, parties };
		});
	}

	connect() {
		return this.resource.connect();
	}

	/** Every party the caller sees, also for the other sections of the page that name parties. */
	get parties(): PartyView[] {
		return this.resource.data?.parties ?? [];
	}

	get rows(): LinkRow[] {
		const data = this.resource.data;
		if (!data) return [];
		return partyLinksOf(this.#partyId, data.links).map((view) => ({
			...view,
			party: data.parties.find((party) => party.id === view.other),
		}));
	}

	/** The parties a new link can point at: everyone else, only organisations for an insurer. */
	candidates(kind: PartyLinkKind): PartyView[] {
		return (this.resource.data?.parties ?? []).filter(
			(view) =>
				view.id !== this.#partyId &&
				!view.party.archived &&
				(!organizationOnly(kind) || view.party.kind === 'organization'),
		);
	}

	/** The insurer's name, for badges and the insurance section. */
	get insurer(): string {
		const data = this.resource.data;
		const id = data ? insurerPartyOf(this.#partyId, data.links) : null;
		return (id && data?.parties.find((view) => view.id === id)?.name) || '';
	}

	add(kind: PartyLinkKind, linkedPartyId: PartyId, note: string) {
		const role = partyLinkRoleFor(this.#roles(), (candidate) => canSetRole(this.#workspace, candidate));
		return this.#workspace.run(
			() =>
				this.#workspace.api.partyLinks.create({
					partyId: this.#partyId,
					linkedPartyId,
					kind,
					role,
					note: note.trim(),
				}),
			{ success: 'ui.ws.link.added' },
		);
	}

	remove(link: PartyLink) {
		return this.#workspace.run(() => this.#workspace.api.partyLinks.remove(link.id), {
			success: 'ui.ws.link.removed',
			undo: () => this.#workspace.api.partyLinks.restore(link),
		});
	}
}
