/** Languages offered for videos and playlists; a stored value outside the list stays selectable. */
export const mediaLanguages = ['de-CH', 'fr-CH', 'it-CH', 'en'] as const;

/** Menu options with the language's own name in the reader's locale, for example «Deutsch» for de-CH. */
export function languageOptions(locale: string, current: string): { value: string; label: string }[] {
	const names = new Intl.DisplayNames([locale], { type: 'language' });
	const name = (code: string) => {
		try {
			return names.of(code.split('-')[0]) ?? code;
		} catch {
			return code;
		}
	};
	const codes: string[] = [...mediaLanguages];
	if (current && !codes.includes(current)) codes.push(current);
	return codes.map((code) => ({ value: code, label: name(code) }));
}
