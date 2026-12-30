import type { RouteDeps } from '../../composition/index.ts';
import { z } from 'zod';
import * as api from '@clinks/contracts/booking';
import { body, empty, json, route, type Router } from '../helpers.ts';

const tags = ['booking'];
const paramId = z.object({ id: z.uuid() });
export function registerBookingAdminRoutes(me: Router, { bookingAdmin }: RouteDeps<'bookingAdmin'>) {
	me.openapi(
		route({ method: 'get', path: '/booking/settings', tags, responses: { 200: json(api.bookingSettingsView) } }, true),
		async (c) => {
			return c.json(await bookingAdmin.readSettings(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'put',
				path: '/booking/settings',
				tags,
				request: { ...body(api.bookingSettingsInput) },
				responses: { 200: json(api.bookingSettingsView) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingAdmin.saveSettings(c.var.claims, c.req.valid('json')), 200);
		},
	);
	me.openapi(
		route(
			{ method: 'get', path: '/booking/therapists', tags, responses: { 200: json(z.array(api.bookingTherapist)) } },
			true,
		),
		async (c) => {
			return c.json(await bookingAdmin.therapists(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'get',
				path: '/booking/contract-templates',
				tags,
				responses: { 200: json(z.array(z.object({ id: z.uuid(), title: z.string() }))) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingAdmin.templateOptions(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{ method: 'get', path: '/booking/types', tags, responses: { 200: json(z.array(api.bookingTypeView)) } },
			true,
		),
		async (c) => {
			return c.json(await bookingAdmin.listTypes(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/types',
				tags,
				request: { ...body(api.bookingTypeInput) },
				responses: { 201: json(api.bookingTypeView) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingAdmin.saveType(c.var.claims, null, c.req.valid('json')), 201);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/types/seed-physio',
				tags,
				responses: { 200: json(z.array(api.bookingTypeView)) },
			},
			true,
		),
		async (c) => {
			return c.json(await bookingAdmin.seed(c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'patch',
				path: '/booking/types/{id}',
				tags,
				request: { params: paramId, ...body(api.updateBookingTypeInput) },
				responses: { 200: json(api.bookingTypeView) },
			},
			true,
		),
		async (c) => {
			return c.json(
				await bookingAdmin.saveType(
					c.var.claims,
					c.req.valid('param').id,
					c.req.valid('json'),
					c.req.valid('json').revision,
				),
				200,
			);
		},
	);
	me.openapi(
		route(
			{
				method: 'delete',
				path: '/booking/types/{id}',
				tags,
				request: { params: paramId },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await bookingAdmin.archive(c.var.claims, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
}
