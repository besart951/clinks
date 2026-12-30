import { it, expect, vi } from 'vitest';
import * as source from '../src/lib/data/data-url.ts';
import { browserPdfAssets } from '../src/lib/data/finance/invoice-pdf-assets.ts';
import { browserContractAssets } from '../src/lib/data/contracts/pdf-assets.ts';

it('lets later documents retry a failed font load and shares successful fonts across reports and contracts', async () => {
	const load = vi
		.spyOn(source, 'bytesOf')
		.mockResolvedValue(new Uint8Array([1]))
		.mockRejectedValueOnce(new Error('offline'));
	try {
		const first = browserPdfAssets();
		expect(browserPdfAssets()).toBe(first);
		await expect(first).rejects.toThrow('offline');
		const [invoice, contract] = await Promise.all([browserPdfAssets(), browserContractAssets()]);
		expect(contract.regular).toBe(invoice.regular);
		expect(contract.bold).toBe(invoice.bold);
		const count = load.mock.calls.length;
		await Promise.all([browserPdfAssets(), browserContractAssets()]);
		expect(load).toHaveBeenCalledTimes(count);
	} finally {
		load.mockRestore();
	}
});
