import { describe, expect, it, vi } from 'vitest';
import type { PatientContract } from '@clinks/contracts/physio-contracts';
import { MockApiError } from '../src/lib/data/database';
import { ContractListModel } from '../src/lib/features/contracts/list.svelte';
import type { Workspace } from '../src/lib/workspace.svelte';

function chart() {
	const list = vi.fn<(patientId: string) => Promise<PatientContract[]>>().mockResolvedValue([]);
	const uploaded = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
	const pendingCount = vi.fn(async () => 1);
	const session = { tenantId: 'practice' };
	const workspace = {
		db: {},
		session,
		sync: { pendingCount, uploaded },
		contractsRepo: { list },
	} as unknown as Workspace;
	return { list, pendingCount, uploaded, session, model: new ContractListModel(workspace, { partyId: 'patient' }) };
}

describe('patient contract list during upload', () => {
	it('opens an existing patient while unrelated changes are still queued', async () => {
		const { list, uploaded, model } = chart();
		await model.list.reload();
		expect(model.list.status).toBe('ready');
		expect(list).toHaveBeenCalledExactlyOnceWith({ partyId: 'patient' });
		expect(uploaded).not.toHaveBeenCalled();
	});

	it('keeps a permission denial without waiting for another upload', async () => {
		const { list, uploaded, model } = chart();
		list.mockRejectedValue(new MockApiError('forbidden', 'Access denied'));
		await model.list.reload();
		expect(model.list.status).toBe('forbidden');
		expect(list).toHaveBeenCalledTimes(1);
		expect(uploaded).not.toHaveBeenCalled();
	});

	it('reports a genuinely missing patient when the queue drains after a rejected write', async () => {
		const { list, uploaded, model } = chart();
		list.mockRejectedValue(new MockApiError('not_found', 'Patient missing'));
		await model.list.reload();
		expect(uploaded).toHaveBeenCalledTimes(1);
		expect(list).toHaveBeenCalledTimes(2);
		expect(model.list.status).toBe('error');
		expect(model.list.data).toBeNull();
		expect(model.list.error).toBe('Patient missing');
	});
	it('rechecks a miss delivered after the upload queue has already drained', async () => {
		const { list, pendingCount, model } = chart();
		list.mockImplementationOnce(async () => {
			pendingCount.mockResolvedValue(0);
			throw new MockApiError('not_found', 'Patient missing');
		});
		await model.list.reload();
		expect(model.list.status).toBe('ready');
		expect(list).toHaveBeenCalledTimes(2);
	});

	it('keeps the pending upload eligible for automatic refresh after a timeout', async () => {
		const { list, uploaded, model } = chart();
		list.mockRejectedValueOnce(new MockApiError('not_found', 'Patient missing'));
		uploaded.mockRejectedValueOnce(new MockApiError('validation', 'Still uploading'));
		await model.list.reload();
		expect(model.retryOnUpload).toBe(true);
		expect(model.list.error).toBe('Still uploading');
	});

	it('does not retry a previous tenant’s request after switching practice during upload', async () => {
		const { list, uploaded, session, model } = chart();
		list.mockRejectedValueOnce(new MockApiError('not_found', 'Patient missing'));
		uploaded.mockImplementationOnce(async () => {
			session.tenantId = 'other-practice';
		});
		await model.list.reload();
		expect(list).toHaveBeenCalledTimes(1);
		expect(model.list.data).toBeNull();
	});
});
