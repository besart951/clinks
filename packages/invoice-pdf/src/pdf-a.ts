import { PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';

/** PDF/A-2b: XMP metadata matching the document info, the sRGB output intent and a file identifier. */
export function setPdfA(
	doc: PDFDocument,
	meta: { title: string; author: string; now: Date; icc: Uint8Array; lang: string },
) {
	const producer = 'CLinks';
	doc.setTitle(meta.title, { showInWindowTitleBar: true });
	doc.setAuthor(meta.author);
	doc.setProducer(producer);
	doc.setCreator(producer);
	doc.setCreationDate(meta.now);
	doc.setModificationDate(meta.now);
	const iso = meta.now.toISOString().replace(/\.\d{3}Z$/u, 'Z');
	const xml = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
<dc:format>application/pdf</dc:format>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(meta.title)}</rdf:li></rdf:Alt></dc:title>
<dc:creator><rdf:Seq><rdf:li>${escapeXml(meta.author)}</rdf:li></rdf:Seq></dc:creator>
<xmp:CreateDate>${iso}</xmp:CreateDate>
<xmp:ModifyDate>${iso}</xmp:ModifyDate>
<xmp:CreatorTool>${producer}</xmp:CreatorTool>
<pdf:Producer>${producer}</pdf:Producer>
<pdfaid:part>2</pdfaid:part>
<pdfaid:conformance>B</pdfaid:conformance>
</rdf:Description>
</rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
	const context = doc.context;
	const metadata = context.stream(new TextEncoder().encode(xml), { Type: 'Metadata', Subtype: 'XML' });
	doc.catalog.set(PDFName.of('Metadata'), context.register(metadata));
	const profile = context.register(context.flateStream(meta.icc, { N: 3 }));
	const intent = context.obj({
		Type: 'OutputIntent',
		S: 'GTS_PDFA1',
		OutputConditionIdentifier: PDFString.of('sRGB'),
		Info: PDFString.of('sRGB IEC61966-2.1'),
		DestOutputProfile: profile,
	});
	doc.catalog.set(PDFName.of('OutputIntents'), context.obj([intent]));
	doc.catalog.set(PDFName.of('Lang'), PDFString.of(meta.lang));
	const id = PDFHexString.of(
		Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
	);
	context.trailerInfo.ID = context.obj([id, id]);
}

function escapeXml(value: string) {
	return value.replace(/[<>&'"]/gu, (char) => `&#${char.charCodeAt(0)};`);
}
