import { Unzip, UnzipInflate, zipSync } from 'fflate';

const maxInput = 10 * 1024 * 1024,
	maxOutput = 32 * 1024 * 1024;
/**
 * XML text in the encoding the file declares by its first bytes (UTF-8, or UTF-16 with or without a byte order mark),
 * so the checks below see what the XML parser will see. UTF-32 is refused: Word never writes it.
 */
function xmlText(bytes: Uint8Array) {
	const [a, b, c, d] = bytes;
	if ((a === 0 && b === 0 && c === 0xfe && d === 0xff) || (a === 0xff && b === 0xfe && c === 0 && d === 0))
		throw invalidDocx();
	if ((a === 0xff && b === 0xfe) || (a !== 0 && b === 0)) return new TextDecoder('utf-16le').decode(bytes);
	if ((a === 0xfe && b === 0xff) || (a === 0 && b !== 0)) return new TextDecoder('utf-16be').decode(bytes);
	return new TextDecoder().decode(bytes);
}
export const invalidDocx = () => new Error('error.ws.contract_docx_invalid');
// Repack only the entries whose actual inflated bytes we counted. A second ZIP reader
// must never choose different entries based on a conflicting central directory.
export function validatedWordArchive(bytes: Uint8Array) {
	if (bytes.length > maxInput || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 3 || bytes[3] !== 4)
		throw invalidDocx();
	const seen = new Set<string>(),
		files: Record<string, Uint8Array> = Object.create(null);
	const limit = Math.min(maxOutput, Math.max(65536, bytes.length * 150));
	let total = 0,
		unfinished = 0,
		unsupported = false;
	const archive = new Unzip((file) => {
		if (seen.size >= 1024 || seen.has(file.name) || /(^\/|\\|(?:^|\/)\.\.(?:\/|$))/.test(file.name))
			throw invalidDocx();
		seen.add(file.name);
		if ((file.originalSize ?? 0) > limit - total) throw invalidDocx();
		if (/^word\/(?:diagrams|drawings|embeddings|media)\//.test(file.name)) unsupported = true;
		let size = 0;
		const chunks: Uint8Array[] = [];
		unfinished++;
		file.ondata = (error, chunk, final) => {
			if (error) throw invalidDocx();
			total += chunk.length;
			size += chunk.length;
			if (total > limit || size > 16 * 1024 * 1024) throw invalidDocx();
			chunks.push(chunk);
			if (final) {
				const data = new Uint8Array(size);
				let offset = 0;
				for (const part of chunks) {
					data.set(part, offset);
					offset += part.length;
				}
				files[file.name] = data;
				unfinished--;
			}
		};
		file.start();
	});
	archive.register(UnzipInflate);
	try {
		for (let i = 0; i < bytes.length; i += 2048) archive.push(bytes.subarray(i, i + 2048), i + 2048 >= bytes.length);
	} catch {
		throw invalidDocx();
	}
	if (unfinished || !files['word/document.xml'] || !files['[Content_Types].xml']) throw invalidDocx();
	if (
		!new TextDecoder()
			.decode(files['[Content_Types].xml'])
			.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml')
	)
		throw invalidDocx();
	const xmlFiles = Object.entries(files).filter(([name]) => name.endsWith('.xml') || name.endsWith('.rels'));
	if (xmlFiles.some(([, b]) => /<!DOCTYPE|<!ENTITY/i.test(xmlText(b)))) throw invalidDocx();
	unsupported ||= /<(?:\w+:)?(?:txbxContent|drawing|pict|altChunk)\b/.test(xmlText(files['word/document.xml']));
	return { archive: zipSync(files, { level: 0 }), unsupported };
}
