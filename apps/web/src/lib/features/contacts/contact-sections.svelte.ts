/** The sections of a contact page that stay hidden while they are empty. */
export const optionalContactSections = ['points', 'addresses', 'labels', 'links', 'employments', 'notes'] as const;
export type OptionalContactSection = (typeof optionalContactSections)[number];

/** What a section opened from «Feld hinzufügen» needs: start with its add form, and say when that form closed. */
export interface SectionReveal {
	start: boolean;
	done: (saved: boolean) => void;
}

/** What the page does around a section opened or hidden again. */
export interface SectionView {
	/** Opens an accordion section by its id: a section the user once collapsed would hold its form inert. */
	open: (id: string) => void;
	/** A section was hidden again; the focus goes back to the menu it was opened from. */
	hidden: () => void;
}

/**
 * Which empty sections of a contact page are shown. An empty section is hidden; «Feld hinzufügen» opens it with its
 * add form, and it hides again when that form is cancelled before anything was saved.
 */
export class ContactSections {
	revealed = $state<OptionalContactSection[]>([]);
	readonly #view: SectionView;

	constructor(view: SectionView) {
		this.#view = view;
	}

	shows(section: OptionalContactSection, count: number): boolean {
		return count > 0 || this.revealed.includes(section);
	}

	reveal(section: OptionalContactSection) {
		this.#view.open(sectionId(section));
		if (!this.revealed.includes(section)) this.revealed = [...this.revealed, section];
	}

	/** Present only for a section just opened from the menu. */
	revealOf(section: OptionalContactSection): SectionReveal | undefined {
		if (!this.revealed.includes(section)) return undefined;
		return {
			start: true,
			done: (saved) => {
				if (saved) return;
				this.revealed = this.revealed.filter((entry) => entry !== section);
				this.#view.hidden();
			},
		};
	}
}

export function sectionId(section: OptionalContactSection): string {
	return `contact.${section}`;
}
