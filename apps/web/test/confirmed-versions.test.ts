import { describe, expect, it } from 'vitest';
import type { StoredDocument } from '@clinks/domain/documents';
import { ConfirmedVersions } from '../src/lib/features/documents/confirmed-versions';

const version = (id: string) => ({ id, size: 15, mimeType: 'text/plain', createdAt: '2026-12-15T10:00:00Z' });
const row = (id: string, tenantId = 'a') =>
	({
		id: 'doc',
		tenantId,
		dataUrl: 'version:' + id,
		mimeType: 'text/plain',
		size: 15,
		revision: 7,
		name: 'Termin.txt',
	}) as StoredDocument;

describe('document versions awaiting sync', () => {
	it('handles a restore overtaking the upload, including intermediate rows and equal sizes', () => {
		const versions = new ConfirmedVersions();
		const initial = row('first');
		versions.confirm(initial, version('second'), [version('first')]);
		expect(versions.reconcile(initial).dataUrl).toBe('version:second');
		versions.confirm(initial, version('restored'), [version('second'), version('first')]);
		expect(versions.reconcile(initial).dataUrl).toBe('version:restored');
		expect(versions.reconcile(row('second')).dataUrl).toBe('version:restored');
		expect(initial.dataUrl).toBe('version:first');
		const synced = row('restored');
		expect(versions.reconcile(synced)).toBe(synced);
		const rows = [synced];
		expect(versions.apply(rows)).toBe(rows);
	});

	it('keeps file metadata together without changing the sync revision or a different tenant', () => {
		const versions = new ConfirmedVersions();
		const original = row('first');
		versions.confirm(original, { id: 'new', size: 51, mimeType: 'image/png' }, [version('first')]);
		const other = row('first', 'b');
		expect(versions.reconcile(other)).toBe(other);
		expect(versions.reconcile(original)).toEqual({
			...original,
			dataUrl: 'version:new',
			size: 51,
			mimeType: 'image/png',
		});
		const concurrent = row('another-device');
		expect(versions.reconcile(concurrent)).toBe(concurrent);
		expect(versions.reconcile(original)).toBe(original);
	});
});
