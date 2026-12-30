import { expect, it, vi } from 'vitest';
import { mailpitSource } from '../../src/adapters/mail/mailpit.ts';

it('distinguishes a failed search from an empty mailbox', async () => {
	const source = mailpitSource('http://mailpit', 'in.example.ch', async () =>
		Response.json({ messages: [] }, { status: 503 }),
	);
	await expect(source.batch(10, new Set(), 80)).rejects.toThrow();
});

it('leaves unsuccessful removals for retry and accepts an already removed letter', async () => {
	const send = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(
			Response.json({
				messages: [
					{ ID: '1', Size: 10 },
					{ ID: '2', Size: 81 },
					{ ID: '3', Size: 10 },
				],
			}),
		)
		.mockResolvedValueOnce(new Response('message'))
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
		.mockResolvedValueOnce(new Response(null, { status: 404 }));
	const source = mailpitSource('http://mailpit', 'in.example.ch', send);
	const batch = await source.batch(2, new Set(['1']), 80);
	expect(batch.messages.map((message) => message.id)).toEqual(['2', '3']);
	expect(await batch.messages[0].read()).toBeNull();
	expect((await batch.messages[1].read())?.toString()).toBe('message');
	await expect(batch.remove('3')).rejects.toThrow();
	await batch.remove('3');
	expect(send).toHaveBeenCalledTimes(4);
	await batch.close();
});
