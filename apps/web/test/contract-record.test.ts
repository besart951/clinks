import { vi, it, expect } from 'vitest';
import { ContractRecordActions } from '../src/lib/features/contracts/record-actions.svelte.ts';

function setup() {
	const session = { scopeVersion: 0, can: vi.fn(() => true), hasModule: () => true };
	const contractsRepo = {
		remind: vi.fn(async () => {}),
		revoke: vi.fn(async () => {}),
		practiceSign: vi.fn(async () => {}),
	};
	const userSignatureRepo = { get: vi.fn(async () => ({ kind: 'typed' as const, name: 'Practice' })) };
	const record = {
		id: 'record',
		scope: 'physio',
		status: 'pending',
		signers: [
			{ roleKey: 'patient', kind: 'external', status: 'pending', signerEmail: 'patient@example.org' },
			{ roleKey: 'staff', kind: 'practice', status: 'pending', signerEmail: null },
		],
	} as const;
	const reload = vi.fn();
	const model = new ContractRecordActions(
		{ session, contractsRepo, userSignatureRepo, message: () => 'offline' },
		() => record,
		reload,
	);
	return { model, session, reload, contractsRepo, userSignatureRepo };
}
it('allows only practice signers and clears signature data after one confirmed submission', async () => {
	const { model, contractsRepo, reload } = setup();
	await model.checkSignature();
	model.select('patient');
	await model.sign();
	expect(contractsRepo.practiceSign).not.toHaveBeenCalled();
	model.select('staff');
	model.place = 'Bern';
	model.saved = true;
	model.values = { checkbox: true };
	await Promise.all([model.sign(), model.sign(), model.remind()]);
	expect(contractsRepo.practiceSign).toHaveBeenCalledExactlyOnceWith('record', {
		roleKey: 'staff',
		place: 'Bern',
		values: { checkbox: true },
		useSavedSignature: true,
	});
	expect(contractsRepo.remind).not.toHaveBeenCalled();
	expect(model.values).toEqual({});
	expect(model.saved).toBe(false);
	expect(reload).toHaveBeenCalledOnce();
});
it('keeps manual entries on failure, then rechecks access before retrying', async () => {
	const { model, session, contractsRepo } = setup();
	contractsRepo.practiceSign.mockRejectedValueOnce(new Error());
	model.select('staff');
	model.values = { signature: { kind: 'typed', name: 'Practice' } };
	await model.sign();
	model.select('staff');
	expect(model.values.signature).toEqual({ kind: 'typed', name: 'Practice' });
	expect(model.action.error).toBe('offline');
	session.can.mockReturnValue(false);
	await model.revoke();
	await model.remind();
	await model.sign();
	expect(contractsRepo.practiceSign).toHaveBeenCalledOnce();
	expect(contractsRepo.revoke).not.toHaveBeenCalled();
	expect(contractsRepo.remind).not.toHaveBeenCalled();
});
it('ignores late signature availability and a reminder after switching tenants', async () => {
	const { model, reload, session } = setup();
	const signature = model.checkSignature();
	const reminder = model.remind();
	session.scopeVersion++;
	await Promise.all([signature, reminder]);
	expect(model.hasSaved).toBe(false);
	expect(reload).not.toHaveBeenCalled();
});
it('drops a late rejection after the details are closed', async () => {
	const { model, contractsRepo } = setup();
	contractsRepo.revoke.mockRejectedValueOnce(new Error());
	const pending = model.revoke();
	model.action.dispose();
	await pending;
	expect(model.action.error).toBe('');
});
