import type { RouteDeps } from '../../composition/index.ts';
import * as phonesContract from '@clinks/contracts/account/phones';
import * as signInContract from '@clinks/contracts/account/sign-in';
import { body, empty, json, route, type Router } from '../helpers.ts';

export function registerPhonePoll(app: Router, { login, caller, deliver }: RouteDeps<'login' | 'caller' | 'deliver'>) {
	app.openapi(
		route({
			method: 'post',
			path: '/auth/phone',
			tags: ['auth'],
			request: body(phonesContract.phonePoll),
			responses: { 200: json(phonesContract.phoneResult) },
		}),
		async (c) => {
			const result = await login.pollPhone(c.req.valid('json'), caller(c));
			return c.json(
				result.status === 'authenticated' ? { status: result.status, session: deliver(c, result.session) } : result,
				200,
			);
		},
	);
}

export function registerAuthRoutes(
	app: Router,
	{
		registration,
		login,
		passwordReset,
		caller,
		deliver,
	}: RouteDeps<'registration' | 'login' | 'passwordReset' | 'caller' | 'deliver'>,
) {
	app.openapi(
		route({
			method: 'post',
			path: '/auth/sign-up',
			tags: ['auth'],
			request: body(signInContract.signUpRequest),
			responses: { 201: json(signInContract.verificationResponse) },
		}),
		async (c) => c.json(await registration.signUp(c.req.valid('json'), caller(c)), 201),
	);

	app.openapi(
		route({
			method: 'post',
			path: '/auth/sign-in',
			tags: ['auth'],
			request: body(signInContract.signInRequest),
			responses: { 200: json(signInContract.signInResponse) },
		}),
		async (c) => {
			const result = await login.signIn(c.req.valid('json'), caller(c));
			return c.json(
				result.status === 'authenticated' ? { status: result.status, session: deliver(c, result.session) } : result,
				200,
			);
		},
	);

	app.openapi(
		route({
			method: 'post',
			path: '/auth/two-factor',
			tags: ['auth'],
			request: body(signInContract.twoFactorRequest),
			responses: { 200: json(signInContract.sessionResponse) },
		}),
		async (c) => c.json(deliver(c, await login.confirmTwoFactor(c.req.valid('json'), caller(c))), 200),
	);

	app.openapi(
		route({
			method: 'post',
			path: '/auth/verify-email',
			tags: ['auth'],
			request: body(signInContract.verifyEmailRequest),
			responses: { 200: json(signInContract.sessionResponse) },
		}),
		async (c) => c.json(deliver(c, await registration.verifyEmail(c.req.valid('json'), caller(c))), 200),
	);

	app.openapi(
		route({
			method: 'post',
			path: '/auth/verify-email/resend',
			tags: ['auth'],
			request: body(signInContract.resendVerificationRequest),
			responses: { 200: json(signInContract.verificationResponse) },
		}),
		async (c) => c.json(await registration.resendVerification(c.req.valid('json').verificationId, caller(c)), 200),
	);

	app.openapi(
		route({
			method: 'post',
			path: '/auth/password-reset/request',
			tags: ['auth'],
			request: body(signInContract.passwordResetRequest),
			responses: { 204: empty() },
		}),
		async (c) => {
			await passwordReset.request(c.req.valid('json').email, caller(c));
			return c.body(null, 204);
		},
	);

	app.openapi(
		route({
			method: 'post',
			path: '/auth/password-reset',
			tags: ['auth'],
			request: body(signInContract.passwordResetConfirm),
			responses: { 204: empty() },
		}),
		async (c) => {
			await passwordReset.reset(c.req.valid('json'), caller(c));
			return c.body(null, 204);
		},
	);
}
