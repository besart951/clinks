import type { InboundSource } from '../../services/ports/inbound.ts';
/** Development: Mailpit catches all mail; only messages to the inbound domain are read and removed. */
export function mailpitSource(baseUrl: string, domain: string, request: typeof fetch = fetch): InboundSource {
	const api = baseUrl.replace(/\/$/, '');
	return {
		async batch(limit, skip, maxBytes) {
			const search = await request(
				`${api}/api/v1/search?query=${encodeURIComponent(`to:"@${domain}"`)}&limit=${limit + skip.size}`,
			);
			if (!search.ok) throw new Error('Mailpit search unavailable');
			const { messages } = (await search.json()) as { messages: { ID: string; Size: number }[] };
			return {
				messages: messages
					.filter(({ ID }) => !skip.has(ID))
					.slice(0, limit)
					.map(({ ID, Size }) => ({
						id: ID,
						size: Size,
						read: async () => {
							if (Size > maxBytes) return null;
							const response = await request(`${api}/api/v1/message/${ID}/raw`);
							if (!response.ok) throw new Error('Mailpit message unavailable');
							return Buffer.from(await response.arrayBuffer());
						},
					})),
				remove: async (id) => {
					const response = await request(`${api}/api/v1/messages`, {
						method: 'DELETE',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ IDs: [id] }),
					});
					if (!response.ok && response.status !== 404) throw new Error('Mailpit removal failed');
				},
				close: async () => {},
			};
		},
	};
}
