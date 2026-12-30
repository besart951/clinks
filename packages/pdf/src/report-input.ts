/** A column of a report table; `width` is a share of the table's width. */
export interface ReportColumn {
	label: string;
	width: number;
	align?: 'left' | 'right';
}

/** One table; `newPage` starts it on a page of its own (a tour plan per person, a plan per client). */
export interface ReportTable {
	heading?: string;
	columns: ReportColumn[];
	/** Cells may hold several lines (`\n`); long text wraps within the column. */
	rows: string[][];
	/** A bold last row, e.g. the hours in total. */
	total?: string[];
	newPage?: boolean;
}

/** A printout made of tables: plans, lists and evaluations, on A4. */
export interface ReportDocument {
	organisation: string;
	title: string;
	subtitle: string;
	/** A line under the subtitle, e.g. that a week is not released yet. */
	note?: string;
	landscape: boolean;
	tables: ReportTable[];
	/** Shown instead of a table without rows. */
	empty: string;
	/** «Gedruckt am …» and «Seite 1 von 3», already translated. */
	printed: string;
	page: (page: number, pages: number) => string;
}
