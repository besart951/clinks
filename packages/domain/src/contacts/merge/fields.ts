export function pickText(primary: string, fallback: string): string {
	return primary.trim() ? primary.trim() : fallback.trim();
}

export function mergeNotes(primary: string, secondary: string): string {
	return [primary.trim(), secondary.trim()]
		.filter((note, index, list) => note !== '' && list.indexOf(note) === index)
		.join('\n\n');
}
