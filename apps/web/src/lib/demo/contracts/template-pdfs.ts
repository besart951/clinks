import type { ContractDemoStore } from './store.ts';
export const baseKey = (id: string) => 'clinks.demo.contract-base.clean.' + id;
export async function cleanBase(file: Blob) {
	const { sanitizeBasePdf } = await import('@clinks/contract-pdf/overlay');
	const bytes = new Uint8Array(await file.arrayBuffer());
	const base = await sanitizeBasePdf(bytes);
	const { sha256 } = await import('@clinks/contract-pdf/pdf-input');
	return {
		file: new Blob([new Uint8Array(base.bytes)], { type: 'application/pdf' }),
		pageCount: base.pageCount,
		sha256: await sha256(base.bytes),
		sourceHash: await sha256(bytes),
	};
}
export async function baseFromDemo(store: ContractDemoStore, version: string) {
	const file = await store.files.get(baseKey(version));
	if (file) return file;
	const original = await store.files.get('clinks.demo.contract-base.' + version);
	if (!original) throw store.error();
	return (await cleanBase(original)).file;
}
