/**
 * A file name a browser keeps: Chrome drops the whole name of a blob download for non-ASCII letters («Rückforderungsbeleg»
 * becomes «download»), so umlauts are written out and other such characters replaced.
 */
export function downloadName(filename: string): string {
	const spelled: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };
	return filename
		.replace(/[äöüÄÖÜß]/g, (letter) => spelled[letter])
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^\x20-\x7e]/g, '-');
}

export function saveWebFile(content: Blob, filename: string) {
	const url = URL.createObjectURL(content);
	const link = document.createElement('a');
	link.href = url;
	link.download = downloadName(filename);
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}
