import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import * as api from '@clinks/contracts/booking';
import { body, empty, json, route, type Router } from '../helpers.ts';

const tags = ['booking'];
const paramId = z.object({ id: z.uuid() });
function stripConfirmation({ confirmConflicts: _confirm, ...fields }: z.infer<typeof api.saveOverrideInput>) {
	return fields;
}

export function registerBookingScheduleRoutes(me: Router, { bookingSchedule }: RouteDeps<'bookingSchedule'>) {
	me.openapi(
		route(
			{
				method: 'get',
				path: '/booking/availability/me',
				tags,
				responses: { 200: json(z.array(api.availabilityRuleInput)) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingSchedule.week(c.var.claims, 'me'), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'put',
				path: '/booking/availability/me',
				tags,
				request: { ...body(api.availabilityWeekInput) },
				responses: { 200: json(z.array(api.availabilityRuleInput)) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingSchedule.week(c.var.claims, 'me', c.req.valid('json').rules), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/booking/availability/{id}',
				tags,
				request: { params: paramId },
				responses: { 200: json(z.array(api.availabilityRuleInput)) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingSchedule.week(c.var.claims, c.req.valid('param').id), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'put',
				path: '/booking/availability/{id}',
				tags,
				request: { params: paramId, ...body(api.availabilityWeekInput) },
				responses: { 200: json(z.array(api.availabilityRuleInput)) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingSchedule.week(c.var.claims, c.req.valid('param').id, c.req.valid('json').rules), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/booking/overrides',
				tags,
				responses: { 200: json(z.array(api.availabilityOverrideView)) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingSchedule.listOverrides(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/overrides',
				tags,
				request: { ...body(api.saveOverrideInput) },
				responses: { 200: json(api.saveOverrideResult) },
			},
			true,
		),
		async (c) => {
			return c.json(
				await bookingSchedule.saveOverride(
					c.var.claims,
					api.availabilityOverrideInput.parse(stripConfirmation(c.req.valid('json'))),
					!!c.req.valid('json').confirmConflicts,
				),
				200,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'delete',
				path: '/booking/overrides/{id}',
				tags,
				request: { params: paramId },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await bookingSchedule.deleteOverride(c.var.claims, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/overrides/import-holidays',
				tags,
				request: { ...body(api.importHolidaysInput) },
				responses: { 200: json(z.array(api.availabilityOverrideView)) },
			},
			true,
		),
		async (c) => {
			return c.json(
				await bookingSchedule.importHolidays(c.var.claims, c.req.valid('json').canton, c.req.valid('json').year),
				200,
			);
		},
	);
}
