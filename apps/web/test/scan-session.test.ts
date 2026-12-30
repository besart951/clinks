import { describe, expect, it, vi } from 'vitest';
import { ScanSession } from '../src/lib/features/documents/scan-session.svelte';
const rendered: string[] = [];
const render = async (file: File, settings: { rotate: number }) => {
	rendered.push(`${file.name}@${settings.rotate}`);
	return { jpeg: new Uint8Array([0xff, 0xd8]), width: 10, height: 14, preview: `blob:${file.name}` };
};

describe('scan session', () => {
	it('renders each photo as a page, turns and orders them', async () => {
		const session = new ScanSession('Scan', render, async () => true);
		await session.add([new File(['a'], 'a.jpg'), new File(['b'], 'b.jpg')]);
		expect(session.pages.map((page) => page.rendered?.preview)).toEqual(['blob:a.jpg', 'blob:b.jpg']);
		expect(session.ready).toBe(true);
		session.rotate(session.pages[0].id);
		await Promise.resolve();
		await Promise.resolve();
		expect(rendered).toContain('a.jpg@90');
		session.move(session.pages[1].id, -1);
		expect(session.pages.map((page) => page.file.name)).toEqual(['b.jpg', 'a.jpg']);
		session.remove(session.pages[0].id);
		expect(session.pages).toHaveLength(1);
		session.name = '  ';
		expect(session.ready).toBe(false);
	});
});

it('disposes a preview that finishes after discard and stops the remaining batch', async () => {
	const pending = Promise.withResolvers<Awaited<ReturnType<typeof render>>>();
	const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
	try {
		const session = new ScanSession(
			'Scan',
			() => pending.promise,
			async () => true,
		);
		const adding = session.add([new File([], 'first'), new File([], 'second')]);
		session.discard();
		pending.resolve(await render(new File([], 'first'), { rotate: 0 }));
		await adding;
		expect(session.pages).toEqual([]);
		expect(revoke).toHaveBeenCalledWith('blob:first');
	} finally {
		revoke.mockRestore();
	}
});

it('keeps a newer scan when the previous PDF finishes saving after discard', async () => {
	const pending = Promise.withResolvers<boolean>();
	const write = vi.fn(() => pending.promise);
	const scan = new ScanSession('First', render, write);
	await scan.add([new File(['a'], 'a.jpg')]);
	const saving = scan.save(null);
	expect(scan.busy).toBe(true);
	expect(await scan.save(null)).toBe(false);
	expect(write).toHaveBeenCalledTimes(1);
	scan.discard();
	await scan.add([new File(['b'], 'b.jpg')]);
	pending.resolve(true);
	expect(await saving).toBe(false);
	expect(scan.pages.map((page) => page.file.name)).toEqual(['b.jpg']);
	expect(scan.busy).toBe(false);
});

it('blocks saving a stale rotation and retains the draft when storage fails', async () => {
	const rotated = Promise.withResolvers<Awaited<ReturnType<typeof render>>>();
	const write = vi
		.fn<import('../src/lib/features/documents/scan-session.svelte').ScanWriter>()
		.mockRejectedValueOnce(new Error('offline'))
		.mockResolvedValueOnce(true);
	const scan = new ScanSession(
		'File.PDF',
		(file, settings) => (settings.rotate ? rotated.promise : render(file, settings)),
		write,
	);
	const file = new File(['a'], 'a.jpg');
	await scan.add([file]);
	const turning = scan.change(scan.pages[0].id, { rotate: 90 });
	expect(scan.ready).toBe(false);
	expect(await scan.save(null)).toBe(false);
	rotated.resolve(await render(file, { rotate: 90 }));
	await turning;
	await expect(scan.save(null)).rejects.toThrow('offline');
	expect(scan.ready).toBe(true);
	expect(scan.busy).toBe(false);
	expect(await scan.save(null)).toBe(true);
	expect(scan.pages).toHaveLength(0);
	expect(write.mock.calls[1][0].name).toBe('File.pdf');
	expect(write.mock.calls[1][0].type).toBe('application/pdf');
});
