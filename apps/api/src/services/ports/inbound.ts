/** Mailbox metadata with a deferred body read. Oversized bodies return null. */
export interface InboundMessage {
	id: string;
	size: number;
	read(): Promise<Buffer | null>;
}

/** One round of reading the mailbox: what is there now, and the connection to remove handled messages. */
export interface InboundBatch {
	messages: InboundMessage[];
	/** Handled (filed, counted as bounce, or not ours): it leaves the mailbox. */
	remove(id: string): Promise<void>;
	close(): Promise<void>;
}

/** The catch-all mailbox: IMAP in production, Mailpit's API in development, memory in tests. */
export interface InboundSource {
	/** Up to `limit` messages, leaving out the ids in `skip`; sources above `maxBytes` return null from `read`. */
	batch(limit: number, skip: ReadonlySet<string>, maxBytes: number): Promise<InboundBatch>;
}

/** A decoded message, independent of mailbox transport and MIME parser. */
export interface InboundLetter {
	messageId: string;
	envelope: string[];
	recipients: string[];
	sender: string;
	fromName: string;
	subject: string;
	text: string;
	sentAt?: Date;
	attachments: readonly { name?: string; type: string; bytes: Buffer }[];
}
