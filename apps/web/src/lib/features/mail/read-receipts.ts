import type { MailMessage } from '@clinks/domain/mail';
import type { MailId } from '@clinks/domain/ids';
import type { RecordWriter } from '@clinks/contracts/repository';

/** Opening a thread shows it as read immediately. A subsequent move of the same
 * revision must use the revision returned by the pending read flag update. */
export class ReadReceipts {
	readonly #pending = new Map<MailId, { from: number; revision: Promise<number> }>();

	constructor(private readonly messages: Pick<RecordWriter<MailMessage>, 'update'>) {}

	revisionOf(mail: MailMessage) {
		const read = this.#pending.get(mail.id);
		return read?.from === mail.revision ? read.revision : mail.revision;
	}

	async mark(rows: readonly MailMessage[], refresh: () => Promise<void>) {
		const writes = rows.map((row) => {
			const pending = this.#pending.get(row.id);
			if (pending?.from === row.revision) return { id: row.id, write: pending };
			const revision = this.messages.update(row.id, row.revision, { read: true }).then(
				(saved) => saved.revision,
				() => row.revision,
			);
			const write = { from: row.revision, revision };
			this.#pending.set(row.id, write);
			return { id: row.id, write };
		});
		try {
			await Promise.all(writes.map(({ write }) => write.revision));
			await refresh();
		} finally {
			for (const { id, write } of writes) if (this.#pending.get(id) === write) this.#pending.delete(id);
		}
	}
}
