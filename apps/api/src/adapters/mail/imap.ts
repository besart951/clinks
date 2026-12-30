import { ImapFlow } from 'imapflow';
import type { InboundSource, InboundMessage } from '../../services/ports/inbound.ts';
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
							if (!(await client.messageDelete(id, { uid: true }))) throw new Error('IMAP removal failed');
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
