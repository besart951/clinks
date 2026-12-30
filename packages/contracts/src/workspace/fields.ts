import { z } from 'zod';

export const id = z.uuid();
export const ids = z.array(id);
export const text = z.string();
export const count = z.int().nonnegative();
export const date = z.iso.date();
export const timestamp = z.iso.datetime({ offset: true });
