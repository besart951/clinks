import { z } from 'zod';
import { required } from './fields.ts';

export const taskSchema = z.object({ title: required }).loose();
export const commentSchema = z.object({ body: required }).loose();
