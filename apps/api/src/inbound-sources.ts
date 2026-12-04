import { ImapFlow } from 'imapflow';
import type { InboundBatch, InboundMessage, InboundSource } from './services/inbound.ts';

/** The catch-all mailbox over IMAP (`imaps://user:password@host:993`); handled messages are deleted. */
export function imapSource(url: string): InboundSource {
	const target = new URL(url);
	return {
		async batch(limit, skip, maxBytes) {
			const client = new ImapFlow({
				host: target.hostname,
				port: Number(target.port || 993),
				secure: target.protocol === 'imaps:',
				auth: { user: decodeURIComponent(target.username), pass: decodeURIComponent(target.password) },
				logger: false,
			});
			await client.connect();
			try {
				const lock = await client.getMailboxLock('INBOX');
				const messages: InboundMessage[] = [];
				try {
					const total = client.mailbox && typeof client.mailbox === 'object' ? client.mailbox.exists : 0;
					if (total > 0 && limit > 0) {
						// Sizes first (cheap), so parked messages are passed over and large ones never downloaded.
						// Read first, act after: IMAP takes no other command while a fetch runs.
						const picked: { uid: number; size: number }[] = [];
						for await (const message of client.fetch('1:*', { uid: true, size: true }, { uid: false })) {
							if (!skip.has(String(message.uid))) picked.push({ uid: message.uid, size: message.size ?? 0 });
							if (picked.length >= limit) break;
						}
						for (const { uid, size } of picked)
							messages.push({
								id: String(uid),
								size,
								read: async () => {
									if (size > maxBytes) return null;
									const m = await client.fetchOne(
										String(uid),
										{ source: { start: 0, maxLength: maxBytes + 1 } },
										{ uid: true },
									);
									if (!m || !m.source) throw new Error('IMAP message unavailable');
									return m.source;
								},
							});
					}
					return {
						messages,
						remove: async (id) => {
							await client.messageDelete(id, { uid: true });
						},
						close: async () => {
							lock.release();
							await client.logout();
						},
					};
				} catch (error) {
					lock.release();
					throw error;
				}
			} catch (error) {
				await client.logout().catch(() => {});
				throw error;
			}
		},
	};
}

/** Development: Mailpit catches all mail; only messages to the inbound domain are read and removed. */
export function mailpitSource(baseUrl: string, domain: string): InboundSource {
	const api = baseUrl.replace(/\/$/, '');
	return {
		async batch(limit, skip, maxBytes) {
			const search = await fetch(
				`${api}/api/v1/search?query=${encodeURIComponent(`to:"@${domain}"`)}&limit=${limit + skip.size}`,
			);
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
							const response = await fetch(`${api}/api/v1/message/${ID}/raw`);
							if (!response.ok) throw new Error('Mailpit message unavailable');
							return Buffer.from(await response.arrayBuffer());
						},
					})),
				remove: async (id) => {
					await fetch(`${api}/api/v1/messages`, {
						method: 'DELETE',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ IDs: [id] }),
					});
				},
				close: async () => {},
			};
		},
	};
}

/** Tests: messages put in by hand. */
export class MemoryInbound implements InboundSource {
	readonly #messages = new Map<string, Buffer>();
	#next = 1;

	deliver(raw: Buffer | string) {
		this.#messages.set(String(this.#next++), Buffer.from(raw));
	}

	get size() {
		return this.#messages.size;
	}

	async batch(limit: number, skip: ReadonlySet<string>, maxBytes: number): Promise<InboundBatch> {
		return {
			messages: [...this.#messages]
				.filter(([id]) => !skip.has(id))
				.slice(0, limit)
				.map(([id, raw]) => ({ id, size: raw.length, read: async () => (raw.length > maxBytes ? null : raw) })),
			remove: async (id) => void this.#messages.delete(id),
			close: async () => {},
		};
	}
}
