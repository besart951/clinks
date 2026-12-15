export function latency(values) {
	const sorted = [...values].sort((a, b) => a - b);
	const percentile = (p) => sorted[Math.ceil(sorted.length * p) - 1] ?? null;
	return { count: sorted.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: sorted.at(-1) ?? null };
}

// One marker per write and one observation per authorised peer, independent of delivery order.
export class Deliveries {
	#writes = new Map();
	#latencies = [];
	#duplicates = 0;
	#expected = 0;
	#last = 0;
	#replays = 0;
	#reconnecting = new Set();
	restarting(users) {
		for (const [marker, write] of this.#writes)
			for (const user of users)
				if (user.tenantId === write.sender.tenantId && !write.pending.has(user.userId))
					this.#reconnecting.add(user.userId + ':' + marker);
	}
	catchUp(end) {
		return this.#expected !== this.#latencies.length ? null : Math.max(0, this.#last - end);
	}

	expect(marker, sender, peers, started, id) {
		if (this.#writes.has(marker)) throw Error('Repeated write marker');
		const pending = new Set(
			peers.filter((p) => p.tenantId === sender.tenantId && p.userId !== sender.userId).map((p) => p.userId),
		);
		this.#expected += pending.size;
		this.#writes.set(marker, { sender, pending, started, id });
	}
	receive(marker, recipient, at, id) {
		const write = this.#writes.get(marker);
		if (!write) return;
		if (write.id !== id) throw Error('Wrong final state row');
		if (write.sender.tenantId !== recipient.tenantId) throw Error('Unexpected tenant');
		if (write.sender.userId === recipient.userId) return;
		if (!write.pending.delete(recipient.userId)) {
			if (this.#reconnecting.delete(recipient.userId + ':' + marker)) this.#replays++;
			else this.#duplicates++;
			return;
		}
		this.#last = Math.max(at, this.#last);
		this.#latencies.push(at - write.started);
	}
	report() {
		return {
			...latency(this.#latencies),
			expected: this.#expected,
			duplicates: this.#duplicates,
			...(this.#replays ? { replays: this.#replays } : {}),
			outstanding: this.#expected - this.#latencies.length,
		};
	}
}
