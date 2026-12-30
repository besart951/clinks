import { it, expect, vi } from 'vitest';
import { PhoneLinkModel } from '../src/lib/features/auth/phone-link.svelte.ts';
import type { PhoneDevices } from '../src/lib/data/account/phones.ts';
import { browserQrImages } from '../src/lib/platform/qr-images.ts';

const idle: Awaited<ReturnType<PhoneDevices['status']>> = { devices: [], awaitingConfirmation: false };
function setup() {
	let now = 0;
	const session = { scopeVersion: 0, refreshPhone: vi.fn(async () => {}) };
	const phones = {
		status: vi.fn(async () => idle),
		link: vi.fn(async () => 'proof'),
		revoke: vi.fn(async () => {}),
	};
	const qr = { png: vi.fn(async (value: string) => 'image:' + value) };
	const model = new PhoneLinkModel(
		{ phones, session, platform: { qr }, t: (key) => key, message: () => 'failure' },
		() => now,
	);
	return { model, phones, session, qr, advance: (ms: number) => (now += ms) };
}

it('discards a status request started before issuing another code', async () => {
	const { model, phones } = setup();
	const previous = Promise.withResolvers<typeof idle>();
	phones.status.mockReturnValueOnce(previous.promise);
	const refreshing = model.refresh();
	await model.start('old', 'backup');
	previous.resolve({ ...idle, awaitingConfirmation: true });
	await refreshing;
	expect(model.qr).toBe('image:clinks:pair:proof');
	expect(model.waiting).toBe(false);
});
it('stops showing an expired code and keeps checking a late confirmation', async () => {
	const { model, advance, phones, session } = setup();
	await model.refresh();
	await model.start('password', 'code');
	advance(120000);
	await model.tick();
	expect(model.qr).toBe('');
	phones.status.mockResolvedValueOnce({ ...idle, awaitingConfirmation: true });
	await model.tick();
	expect(model.waiting).toBe(true);
	phones.status.mockResolvedValueOnce({ ...idle, devices: [{ id: 'added', label: 'Phone', current: false }] });
	await model.tick();
	expect(model.waiting).toBe(false);
	expect(session.refreshPhone).toHaveBeenCalledOnce();
	const calls = phones.status.mock.calls.length;
	await model.tick();
	expect(phones.status).toHaveBeenCalledTimes(calls);
});
it('coalesces slow polls and suppresses a delayed failure after disposal', async () => {
	const { model, phones } = setup();
	const result = Promise.withResolvers<typeof idle>();
	phones.status.mockReturnValueOnce(result.promise);
	const first = model.refresh();
	const second = model.refresh();
	expect(phones.status).toHaveBeenCalledOnce();
	model.dispose();
	result.reject(new Error());
	await Promise.all([first, second]);
	expect(model.error).toBe('');
});
it('will not send two codes or display the result under a different account', async () => {
	const { model, phones, session, qr } = setup();
	const pending = Promise.withResolvers<string>();
	phones.link.mockReturnValueOnce(pending.promise);
	const start = model.start('first', 'code');
	await model.start('second', 'code');
	await expect.poll(() => phones.link.mock.calls.length).toBe(1);
	expect(phones.link).toHaveBeenCalledExactlyOnceWith('first', 'code');
	session.scopeVersion++;
	pending.resolve('old');
	await start;
	expect(qr.png).not.toHaveBeenCalled();
	expect(model.qr).toBe('');
});
it('does not display a QR after a slow render consumes the time window', async () => {
	const { model, advance, qr } = setup();
	qr.png.mockImplementationOnce(async () => {
		advance(120001);
		return 'expired';
	});
	await model.start('password', '');
	expect(model.qr).toBe('');
});
it('does not disclose the input text in the generated SVG', async () => {
	const value = 'https://example.org/a?b=test-private';
	const preview = await browserQrImages.preview(value, 1);
	expect(preview).toMatch(/^data:image\/svg\+xml/);
	const content = decodeURIComponent(preview.slice(preview.indexOf(',') + 1));
	expect(content).toContain('<svg');
	expect(content).not.toContain('test-private');
	const saved = await browserQrImages.file(value, 'svg');
	expect(saved.type).toBe('image/svg+xml');
	expect(await saved.text()).toContain('<path');
});
it('distinguishes an existing device from a new one and retries a failed account refresh', async () => {
	const { model, phones, session } = setup();
	const previous = { ...idle, devices: [{ id: 'old', label: 'First', current: false }] };
	phones.status.mockResolvedValue(previous);
	await model.start('password', 'code');
	await model.tick();
	expect(model.qr).not.toBe('');
	expect(session.refreshPhone).not.toHaveBeenCalled();
	phones.status.mockResolvedValue({
		...idle,
		devices: [...previous.devices, { id: 'new', label: 'Next', current: false }],
	});
	session.refreshPhone.mockRejectedValueOnce(new Error());
	await model.tick();
	expect(model.qr).toBe('');
	expect(model.error).toBe('error.ws.offline');
	await model.tick();
	expect(model.error).toBe('');
	expect(session.refreshPhone).toHaveBeenCalledTimes(2);
});
it('requires confirmation for each revocation, blocking duplicate submission', async () => {
	const { model, phones, session } = setup();
	await model.revoke('a');
	await model.revoke('b');
	expect(phones.revoke).not.toHaveBeenCalled();
	const remove = model.revoke('b');
	await model.revoke('b');
	await remove;
	expect(phones.revoke).toHaveBeenCalledExactlyOnceWith('b');
	expect(session.refreshPhone).toHaveBeenCalledOnce();
	expect(model.confirm).toBe('');
});
it('requires a reliable device list before issuing a one-time code, and can retry', async () => {
	const { model, phones, qr } = setup();
	phones.status.mockRejectedValueOnce(new Error());
	await model.start('first', 'backup');
	expect(model.error).toBe('error.ws.offline');
	expect(phones.link).not.toHaveBeenCalled();
	expect(qr.png).not.toHaveBeenCalled();
	await model.start('second', 'next');
	expect(model.error).toBe('');
	expect(phones.link).toHaveBeenCalledExactlyOnceWith('second', 'next');
	expect(model.qr).toBe('image:clinks:pair:proof');
});
it('can hide a code during revocation without abandoning device or account updates', async () => {
	const { model, phones, session } = setup();
	phones.status.mockResolvedValueOnce({ ...idle, devices: [{ id: 'old', label: 'First', current: false }] });
	await model.start('password', 'code');
	await model.revoke('old');
	const pending = Promise.withResolvers<void>();
	phones.revoke.mockReturnValueOnce(pending.promise);
	const removing = model.revoke('old');
	model.closeCode();
	pending.resolve();
	await removing;
	expect(model.busy).toBe(false);
	expect(model.devices).toEqual([]);
	expect(session.refreshPhone).toHaveBeenCalledOnce();
	expect(model.qr).toBe('');
});
it('notices a phone that finishes scanning after the code was hidden', async () => {
	const { model, phones, session } = setup();
	await model.start('password', 'code');
	model.closeCode();
	phones.status.mockResolvedValueOnce({ ...idle, devices: [{ id: 'new', label: 'New', current: false }] });
	await model.tick();
	expect(model.devices.map((d) => d.id)).toEqual(['new']);
	expect(session.refreshPhone).toHaveBeenCalledOnce();
});
it('drops queued credentials if the account changes during the initial status request', async () => {
	const { model, phones, session } = setup();
	const status = Promise.withResolvers<typeof idle>();
	phones.status.mockReturnValueOnce(status.promise);
	const starting = model.start('password', 'recovery');
	session.scopeVersion++;
	status.resolve(idle);
	await starting;
	expect(phones.link).not.toHaveBeenCalled();
});
