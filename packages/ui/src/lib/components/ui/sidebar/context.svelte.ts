import { createContext } from 'svelte';
import { innerWidth } from 'svelte/reactivity/window';

export class SidebarState {
	open = $state(true);
	mobile = $state(false);
	readonly minWidth = 192;
	// Reserve room for the main view at the desktop breakpoint.
	readonly maxWidth = $derived(Math.max(this.minWidth, Math.min(416, (innerWidth.current ?? 1024) - 480)));
	preferredWidth = $state(256);
	readonly width = $derived(Math.max(this.minWidth, Math.min(this.maxWidth, this.preferredWidth)));
	variant = $derived(this.open ? ('expanded' as const) : ('collapsed' as const));

	toggle(opener?: HTMLElement) {
		if (this.mobile) {
			// Some browsers leave focus on the page when a button is tapped. Give the sheet its return target.
			opener?.focus({ preventScroll: true });
			this.open = true;
		} else this.open = !this.open;
	}
	close() {
		this.open = false;
	}
}

export const [getSidebarContext, setSidebarContext] = createContext<SidebarState>();
