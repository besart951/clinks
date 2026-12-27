import { createContext, type Snippet } from 'svelte';

export interface RecordHeading {
	back: { path: string; label: string };
	menu?: Snippet;
}

/** A mounted detail page lends its back link and menu to the phone toolbar. */
export class MobileHeading {
	private read = $state.raw<(() => RecordHeading) | undefined>();
	readonly record = $derived(this.read?.());

	register(read: () => RecordHeading) {
		this.read = read;
		return () => {
			if (this.read === read) this.read = undefined;
		};
	}
}

export const [useMobileHeading, setMobileHeading] = createContext<MobileHeading>();
