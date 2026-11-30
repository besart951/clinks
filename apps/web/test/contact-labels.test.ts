import assert from 'node:assert/strict';
import { it } from 'vitest';
import type { LabelId } from '@clinks/domain/ids';
import { chooseLabel } from '../src/lib/features/contacts/contact-labels.ts';

const ids = (...values: string[]) => values as LabelId[];
const group = (multiple: boolean) => ({ multiple, options: ids('biel', 'lyss').map((id) => ({ id })) });

it('chooses one option of a single-choice group and flips options of a multiple-choice group', () => {
	assert.deepEqual(chooseLabel(ids('vip', 'biel'), group(false), 'lyss' as LabelId), ids('vip', 'lyss'));
	assert.deepEqual(chooseLabel(ids('vip', 'biel'), group(false), null), ids('vip'));
	assert.deepEqual(chooseLabel(ids('biel'), group(true), 'lyss' as LabelId), ids('biel', 'lyss'));
	assert.deepEqual(chooseLabel(ids('biel', 'lyss'), group(true), 'biel' as LabelId), ids('lyss'));
});
