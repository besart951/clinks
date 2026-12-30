import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { documentProblem } from '../src/documents/documents.ts';

describe('document upload validation', () => {
	it('checks the format from both the name and the declared type', () => {
		const pdf = new TextEncoder().encode('%PDF-1.4');
		assert.equal(documentProblem('Brief.PDF', 'application/pdf', pdf.length, pdf), null);
		assert.equal(documentProblem('Bild.PNG', 'application/octet-stream', pdf.length, pdf), 'error.ws.document_type');
		assert.equal(documentProblem('Scan', 'IMAGE/JPEG', pdf.length, pdf), 'error.ws.document_type');
		assert.equal(documentProblem('Notiz.txt', 'text/html; charset=utf-8', pdf.length, pdf), 'error.ws.document_type');
	});
	it('rejects empty files, invalid names and executable headers', () => {
		assert.equal(documentProblem('Brief.txt', 'text/plain', 0), 'error.ws.document_empty');
		for (const name of ['   ', 'setup.ExE. ', 'a\nb', 'Test.svg']) {
			assert.equal(documentProblem(name, '', 2), 'error.ws.document_type');
		}
		assert.equal(documentProblem('Brief.txt', 'text/plain', 2, Uint8Array.of(77, 90)), 'error.ws.document_type');
	});
});
