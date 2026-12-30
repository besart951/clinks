import { zipFiles } from './zip.ts';

/** A cell: text, a number, or a date / time of day that Excel shows and sorts as such. */
export type XlsxCell = string | number | { date: string } | { time: string } | null;

export interface XlsxSheet {
	name: string;
	columns: { label: string; width: number }[];
	rows: XlsxCell[][];
}

const escape = (text: string) =>
	text.replace(/[<>&"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char]!);

/** «A», «B», … «AA» for a column number from 0. */
export function columnName(index: number): string {
	let name = '';
	for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26))
		name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
	return name;
}

/** Days since 1899-12-30, Excel's date numbers. */
function serial(date: string): number {
	const [year, month, day] = date.split('-').map(Number);
	return (Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function cell(value: XlsxCell, ref: string): string {
	if (value === null || value === '') return '';
	if (typeof value === 'number') return `<c r="${ref}"><v>${value}</v></c>`;
	if (typeof value === 'string')
		return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
	if ('date' in value) return `<c r="${ref}" s="2"><v>${serial(value.date)}</v></c>`;
	const [hours, minutes] = value.time.split(':').map(Number);
	return `<c r="${ref}" s="3"><v>${(hours * 60 + minutes) / 1440}</v></c>`;
}

function sheetXml(sheet: XlsxSheet): string {
	const last = `${columnName(sheet.columns.length - 1)}${sheet.rows.length + 1}`;
	const header = sheet.columns
		.map(
			(column, index) => `<c r="${columnName(index)}1" t="inlineStr" s="1"><is><t>${escape(column.label)}</t></is></c>`,
		)
		.join('');
	const rows = sheet.rows
		.map(
			(row, rowIndex) =>
				`<row r="${rowIndex + 2}">${row.map((value, index) => cell(value, `${columnName(index)}${rowIndex + 2}`)).join('')}</row>`,
		)
		.join('');
	const widths = sheet.columns
		.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.width}" customWidth="1"/>`)
		.join('');
	return (
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
		// The header row stays in view while scrolling.
		'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
		`<cols>${widths}</cols><sheetData><row r="1">${header}</row>${rows}</sheetData>` +
		`<autoFilter ref="A1:${last}"/></worksheet>`
	);
}

/**
 * An Excel workbook (.xlsx) with filterable sheets: a bold, frozen header row, an autofilter over the table,
 * dates and times as real values. Written by hand on the ZIP writer: no library is needed for this much.
 */
export function xlsxWorkbook(sheets: XlsxSheet[]): Uint8Array<ArrayBuffer> {
	const encoder = new TextEncoder();
	const file = (name: string, text: string) => ({ name, bytes: encoder.encode(text), modified: new Date() });
	const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
	const names = sheets.map((sheet) => escape(sheet.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31)));
	return zipFiles([
		file(
			'[Content_Types].xml',
			`${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
				'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
				'<Default Extension="xml" ContentType="application/xml"/>' +
				'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
				'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
				sheets
					.map(
						(_, index) =>
							`<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
					)
					.join('') +
				'</Types>',
		),
		file(
			'_rels/.rels',
			`${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
				'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
				'</Relationships>',
		),
		file(
			'xl/workbook.xml',
			`${xml}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
				names.map((name, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('') +
				'</sheets><definedNames>' +
				names
					.map(
						(name, index) =>
							`<definedName name="_xlnm._FilterDatabase" localSheetId="${index}" hidden="1">'${name}'!$A$1:$${columnName(sheets[index].columns.length - 1)}$${sheets[index].rows.length + 1}</definedName>`,
					)
					.join('') +
				'</definedNames></workbook>',
		),
		file(
			'xl/_rels/workbook.xml.rels',
			`${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
				sheets
					.map(
						(_, index) =>
							`<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
					)
					.join('') +
				`<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
				'</Relationships>',
		),
		file(
			'xl/styles.xml',
			`${xml}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
				'<numFmts count="2"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/></numFmts>' +
				'<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
				'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
				'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
				'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
				'<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
				'<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
				'<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
				'<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
				'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
				'</styleSheet>',
		),
		...sheets.map((sheet, index) => file(`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet))),
	]);
}

const workbookMediaType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function xlsxBlob(sheets: XlsxSheet[]) {
	return new Blob([xlsxWorkbook(sheets)], { type: workbookMediaType });
}

export function xlsxFile(sheets: XlsxSheet[], name: string) {
	return new File([xlsxWorkbook(sheets)], name, { type: workbookMediaType });
}
