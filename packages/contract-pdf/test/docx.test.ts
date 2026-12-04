import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { importDocxToTiptap, wordHtmlToDocument } from '../src/word.ts';
const types =
	'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
function word(contents: string, other: Record<string, Uint8Array> = {}) {
	return zipSync({
		'[Content_Types].xml': strToU8(types),
		'word/document.xml': strToU8(
			'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
				contents +
				'</w:body></w:document>',
		),
		...other,
	});
}
/** Little-endian UTF-16 bytes, as Word could write them. */
function utf16(text: string) {
	const bytes = new Uint8Array(text.length * 2);
	for (let i = 0; i < text.length; i++) {
		bytes[i * 2] = text.charCodeAt(i) & 0xff;
		bytes[i * 2 + 1] = text.charCodeAt(i) >> 8;
	}
	return bytes;
}
describe('Word import', () => {
	it('imports real WordprocessingML as editable text and preserves emphasis', async () => {
		const result = await importDocxToTiptap(
			word('<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Kündigung – Léa</w:t></w:r></w:p>'),
		);
		expect(result.documentJson.content?.[0]).toMatchObject({
			type: 'paragraph',
			content: [{ type: 'text', text: 'Kündigung – Léa', marks: [{ type: 'bold' }] }],
		});
	});
	it('warns about omitted artwork', async () => {
		const result = await importDocxToTiptap(word('<w:p/>', { 'word/media/unused.bin': Uint8Array.of(0) }));
		expect(result.warnings).toContain('ui.ws.contract_docx_warning');
	});
	it('accepts only semantic content, keeps nested tables and lists valid', () => {
		const doc = wordHtmlToDocument(
			'<h2>Titel</h2><p class="removed" style="color:red"><i>Text</i><script>discard</script><img alt="discard"></p><ol><li>Erstens</li></ol><table><tr><th>Kopf</th><td>Text</td></tr></table>',
		);
		const encoded = JSON.stringify(doc);
		expect(encoded).not.toMatch(/discard|class|style|color:red|script|img/);
		expect(doc.content?.map((n) => n.type)).toEqual(['heading', 'paragraph', 'orderedList', 'table']);
		expect(doc.content?.[2].content?.[0].content?.[0].type).toBe('paragraph');
	});
	it('enforces input format, file size and actual expanded-size limits', async () => {
		for (const bytes of [
			new Uint8Array(),
			new Uint8Array(10 * 1024 * 1024 + 1),
			zipSync({ hello: strToU8('World') }),
			word('<w:p/>', { 'word/media/blank.bin': new Uint8Array(800000) }),
			// A DTD hidden from a UTF-8 reading: UTF-16 with and without a byte order mark, and UTF-32.
			word('<w:p/>', { 'word/settings.xml': utf16('\ufeff<!DOCTYPE x [<!ENTITY a "b">]><x/>') }),
			word('<w:p/>', { 'word/settings.XmL': utf16('<!DOCTYPE x [<!ENTITY a "b">]><x/>') }),
			word('<w:p/>', { 'word/settings.xml': new Uint8Array([0xff, 0xfe, 0, 0, 0x3c, 0, 0, 0]) }),
		]) {
			await expect(importDocxToTiptap(bytes)).rejects.toThrow('error.ws.contract_docx_invalid');
		}
	});
});
