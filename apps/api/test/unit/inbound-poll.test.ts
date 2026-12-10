import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryInbound } from '../../src/inbound-sources.ts';
import { InboundMail, maxMessageBytes } from '../../src/services/inbound.ts';
import type { Services } from '../../src/services/context.ts';

/** Every lookup of a filing address fails, as a broken message or an outage would. */
const failing = {
	now: () => new Date(),
	db: {
		selectFrom: () => {
			throw new Error('boom');
		},
	},
} as unknown as Services;
const mail = (subject: string) => `To: ablage-x@in.clinks.test\r\nFrom: a@example.ch\r\nSubject: ${subject}\r\n\r\nx`;

describe('inbound polling', () => {
	const events: string[] = [];
	beforeEach(() => {
		events.length = 0;
		for (const level of ['error', 'warn'] as const)
			vi.spyOn(console, level).mockImplementation((line: string) => void events.push(JSON.parse(line).event));
	});
	afterEach(() => vi.restoreAllMocks());

	it('parks a message after repeated failures so the next mail is read', async () => {
		const box = new MemoryInbound();
		for (let i = 0; i < 50; i++) box.deliver(mail('kaputt ' + i));
		const inbound = new InboundMail(failing, box, 'in.clinks.test');
		for (let round = 0; round < 5; round++) expect(await inbound.poll()).toBe(0);
		expect(events.filter((e) => e === 'mail.inbound_message_parked')).toHaveLength(50);
		// Mail arriving after 50 broken ones is no longer stuck behind them.
		box.deliver('To: someone@elsewhere.example\r\nSubject: neu\r\n\r\nx');
		expect(await inbound.poll()).toBe(1);
		expect(box.size).toBe(50);
	});

	it('logs and removes a too large message without reading it', async () => {
		const box = new MemoryInbound();
		box.deliver(Buffer.alloc(maxMessageBytes + 1, 65));
		const read = vi.spyOn(box, 'batch');
		expect(await new InboundMail(failing, box, 'in.clinks.test').poll()).toBe(1);
		expect(await (await read.mock.results[0].value).messages[0].read()).toBeNull();
		expect(events).toEqual(['mail.inbound_too_large']);
		expect(box.size).toBe(0);
	});
});
