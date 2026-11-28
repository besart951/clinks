import Fuse from 'fuse.js';

export interface SearchOption {
	value: string;
	label: string;
	detail?: string;
	keywords?: string;
}

function normalize(text: string) {
	return text
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.replace(/([aou])e/g, '$1')
		.replace(/ß/g, 'ss')
		.trim();
}

export function createOptionSearch<T extends SearchOption>(options: T[]) {
	const rows = options.map((option) => {
		const name = normalize(option.label);
		const extra = normalize([option.detail, option.keywords].filter(Boolean).join(' '));
		return { option, name, extra, words: (name + ' ' + extra).split(/\s+/) };
	});
	const fuse = new Fuse(rows, {
		keys: [
			{ name: 'name', weight: 0.85 },
			{ name: 'extra', weight: 0.15 },
		],
		threshold: 0.36,
		ignoreLocation: true,
		includeScore: true,
	});
	return (query: string): T[] => {
		const text = normalize(query);
		if (!text) return options;
		const terms = [...new Set(text.split(/\s+/))];
		const scores = terms.map((term) => {
			const matches = new Map<number, number>();
			if (term.length >= 3) {
				for (const { refIndex, score } of fuse.search(term)) matches.set(refIndex, 1 + (score ?? 1));
			}
			rows.forEach((row, index) => {
				if (row.words.some((word) => word.startsWith(term))) matches.set(index, 0);
			});
			return matches;
		});
		return rows
			.flatMap((row, index) => {
				if (!scores.every((term) => term.has(index))) return [];
				const rank =
					row.name === text
						? -2
						: row.name.startsWith(text)
							? -1
							: scores.reduce((sum, term) => sum + term.get(index)!, 0);
				return [{ option: row.option, rank }];
			})
			.sort((a, b) => a.rank - b.rank)
			.map((row) => row.option);
	};
}
