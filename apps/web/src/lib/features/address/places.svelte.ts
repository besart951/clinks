import { isDomesticAddress } from '@clinks/domain/address';

type Directory = { source: string; places: Readonly<Record<string, readonly string[]>> };

/**
 * The places of Switzerland and Liechtenstein per postal code (Amtliches Ortschaftenverzeichnis, swisstopo), for
 * suggesting the city once the postal code is typed. The directory (about 80 kB) is not in the start bundle: it is
 * loaded with `import()` the first time an address is edited. Source and updates: docs/ops/plz-verzeichnis.md.
 *
 * The directory lists the postal codes of building addresses only; P.O. box and company codes such as 3001 are
 * missing, so an unknown code is a hint to check, never a reason to refuse the address.
 */
class SwissPlaces {
	#directory = $state<Directory | null>(null);
	#loading: Promise<void> | null = null;

	/** Starts loading the directory; safe to call again. */
	load(): Promise<void> {
		this.#loading ??= import('./swiss-places.json').then((module) => {
			this.#directory = module.default;
		});
		return this.#loading;
	}

	/** The places for a domestic four-digit postal code: `null` while there is nothing to look up (yet). */
	of(zip: string, country?: string): readonly string[] | null {
		// Asking starts the loading, so the directory is there by the time the code is complete.
		if (!this.#directory) void this.load();
		const code = zip.trim();
		if (!this.#directory || !isDomesticAddress(country) || !/^\d{4}$/u.test(code)) return null;
		return this.#directory.places[code] ?? [];
	}

	/** The loading directory, or `null` once it is there. */
	pending(): Promise<void> | null {
		return this.#directory ? null : this.load();
	}

	/** A domestic four-digit code the directory does not list (only once it is loaded). */
	unknown(zip: string, country?: string): boolean {
		return this.of(zip, country)?.length === 0;
	}

	/** The attribution the directory's terms of use ask for. */
	get source(): string {
		return this.#directory?.source ?? '';
	}
}

export const swissPlaces = new SwissPlaces();
