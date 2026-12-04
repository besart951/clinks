/**
 * A signer's colour: the dot in the inspector matches their field chips in the document (`data-tone` in
 * RichDocument). Indexed by `Studio.toneOf`.
 */
export const signerToneDots = ['bg-sky-500', 'bg-green-600', 'bg-orange-500', 'bg-pink-600'] as const;
/** The same colour as a dashed frame: a signer's block in the overview below the document. */
export const signerToneFrames = [
	'border-sky-500/60 bg-sky-500/10',
	'border-green-600/60 bg-green-600/10',
	'border-orange-500/60 bg-orange-500/10',
	'border-pink-600/60 bg-pink-600/10',
] as const;
