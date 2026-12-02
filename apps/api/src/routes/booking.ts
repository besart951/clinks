import { z } from 'zod';
import * as api from '@clinks/contracts/booking';
import { asTenantSystem } from '@clinks/db/scope';
import { computeMonthAvailability, suggestSeriesSlots } from '@clinks/domain/availability';
import { body, empty, json, route, type Router, type RouteDeps } from './helpers.ts';
import { bookingTemplateOptions } from '../services/booking/default-contract.ts';
import { BookingAdmin } from '../services/booking/admin.ts';
import { availability, branding, inPractice, therapists } from '../services/booking/catalog.ts';
import { createHold, resend, confirm } from '../services/booking/holds.ts';
import { manage, cancel, reschedule, decide, inbox } from '../services/booking/manage.ts';
const paramId = z.object({ id: z.uuid() }),
	paramSlug = z.object({ slugOrToken: z.string().min(1).max(128) }),
	paramToken = z.object({ token: z.string().min(20).max(128) }),
	paramHold = paramSlug.extend({ holdId: z.uuid() });
function stripConfirmation({ confirmConflicts: _confirm, ...fields }: z.infer<typeof api.saveOverrideInput>) {
	return fields;
}
export function registerBookingRoutes(app: Router, me: Router, { services, caller }: RouteDeps) {
	const tags = ['booking'],
		admin = new BookingAdmin(services);
	me.openapi(
		route({ method: 'get', path: '/booking/settings', tags, responses: { 200: json(api.bookingSettingsView) } }, true),
		async (c) => {
			return c.json(await admin.readSettings(c.var.claims), 200);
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
			return c.json(await admin.saveSettings(c.var.claims, c.req.valid('json')), 200);
		},
	);
	me.openapi(
		route(
			{ method: 'get', path: '/booking/therapists', tags, responses: { 200: json(z.array(api.bookingTherapist)) } },
			true,
		),
		async (c) => {
			return c.json(await admin.manage(c.var.claims, (tx) => therapists(tx)), 200);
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
			return c.json(
				await admin.manage(c.var.claims, (tx, tenantId) =>
					asTenantSystem(tx, { tenantId, userId: c.var.claims.sub }, bookingTemplateOptions),
				),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'get', path: '/booking/types', tags, responses: { 200: json(z.array(api.bookingTypeView)) } },
			true,
		),
		async (c) => {
			return c.json(await admin.listTypes(c.var.claims), 200);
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
			return c.json(await admin.saveType(c.var.claims, null, c.req.valid('json')), 201);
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
			return c.json(await admin.seed(c.var.claims), 200);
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
				await admin.saveType(c.var.claims, c.req.valid('param').id, c.req.valid('json'), c.req.valid('json').revision),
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
			await admin.archive(c.var.claims, c.req.valid('param').id);
			return c.body(null, 204);
		},
	);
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
			return c.json(await admin.week(c.var.claims, 'me'), 200);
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
			return c.json(await admin.week(c.var.claims, 'me', c.req.valid('json').rules), 200);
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
			return c.json(await admin.week(c.var.claims, c.req.valid('param').id), 200);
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
			return c.json(await admin.week(c.var.claims, c.req.valid('param').id, c.req.valid('json').rules), 200);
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
			return c.json(await admin.listOverrides(c.var.claims), 200);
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
				await admin.saveOverride(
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
			await admin.deleteOverride(c.var.claims, c.req.valid('param').id);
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
				await admin.importHolidays(c.var.claims, c.req.valid('json').canton, c.req.valid('json').year),
				200,
			);
		},
	);
	me.openapi(
		route(
			{ method: 'get', path: '/booking/inbox', tags, responses: { 200: json(z.array(api.bookingInboxItem)) } },
			true,
		),
		async (c) => {
			return c.json(await inbox(services, c.var.claims), 200);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/inbox/{id}/approve',
				tags,
				request: { params: paramId, ...body(api.inboxDecision) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await decide(services, c.var.claims, caller(c), c.req.valid('param').id, true, c.req.valid('json').note);
			return c.body(null, 204);
		},
	);
	me.openapi(
		route(
			{
				method: 'post',
				path: '/booking/inbox/{id}/decline',
				tags,
				request: { params: paramId, ...body(api.inboxDecision) },
				responses: { 204: empty() },
			},
			true,
		),
		async (c) => {
			await decide(services, c.var.claims, caller(c), c.req.valid('param').id, false, c.req.valid('json').note);
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/booking/manage/{token}',
			tags,
			request: { params: paramToken },
			responses: { 200: json(api.manageView) },
		}),
		async (c) => {
			return c.json(await manage(services, c.req.valid('param').token, caller(c)), 200);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/manage/{token}/cancel',
			tags,
			request: { params: paramToken, ...body(api.cancelInput) },
			responses: { 204: empty() },
		}),
		async (c) => {
			await cancel(services, c.req.valid('param').token, caller(c), c.req.valid('json').appointmentId);
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/manage/{token}/reschedule',
			tags,
			request: { params: paramToken, ...body(api.rescheduleInput) },
			responses: { 204: empty() },
		}),
		async (c) => {
			await reschedule(
				services,
				c.req.valid('param').token,
				caller(c),
				c.req.valid('json').appointmentId,
				c.req.valid('json').slot,
			);
			return c.body(null, 204);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/booking/{slugOrToken}',
			tags,
			request: { params: paramSlug },
			responses: { 200: json(api.publicBooking) },
		}),
		async (c) => {
			return c.json(
				await inPractice(services, c.req.valid('param').slugOrToken, caller(c), (tx, tenantId, config) =>
					branding(tx, tenantId, config, services.config.WEB_ORIGIN),
				),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'get',
			path: '/public/booking/{slugOrToken}/availability',
			tags,
			request: { params: paramSlug, query: api.availabilityQuery },
			responses: { 200: json(api.monthAvailability) },
		}),
		async (c) => {
			return c.json(
				await inPractice(services, c.req.valid('param').slugOrToken, caller(c), async (tx, _tid, s) => {
					const q = c.req.valid('query');
					return computeMonthAvailability(await availability(tx, s, q.typeId, services.now()), q.month, q.assigneeId);
				}),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/series-preview',
			tags,
			request: { params: paramSlug, ...body(api.seriesInput) },
			responses: { 200: json(api.seriesView) },
		}),
		async (c) => {
			return c.json(
				await inPractice(services, c.req.valid('param').slugOrToken, caller(c), async (tx, _tid, s) => {
					const q = c.req.valid('json');
					return suggestSeriesSlots(await availability(tx, s, q.typeId, services.now()), q.first, q.rhythm, q.count);
				}),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/holds',
			tags,
			request: { params: paramSlug, ...body(api.holdInput) },
			responses: { 201: json(api.holdResponse) },
		}),
		async (c) => {
			return c.json(await createHold(services, c.req.valid('param').slugOrToken, caller(c), c.req.valid('json')), 201);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/holds/{holdId}/resend',
			tags,
			request: { params: paramHold },
			responses: { 200: json(api.holdResponse) },
		}),
		async (c) => {
			return c.json(
				await resend(services, c.req.valid('param').slugOrToken, caller(c), c.req.valid('param').holdId),
				200,
			);
		},
	);
	app.openapi(
		route({
			method: 'post',
			path: '/public/booking/{slugOrToken}/holds/{holdId}/confirm',
			tags,
			request: { params: paramHold, ...body(api.confirmInput) },
			responses: { 200: json(api.confirmedBooking) },
		}),
		async (c) => {
			return c.json(
				await confirm(
					services,
					c.req.valid('param').slugOrToken,
					caller(c),
					c.req.valid('param').holdId,
					c.req.valid('json').code,
				),
				200,
			);
		},
	);
}
