import type { Services } from '../services/context.ts';
import { Registration } from '../services/auth/registration.ts';
import { Passwords } from '../services/auth/passwords.ts';
import { verifyPhoneProof } from '../adapters/auth/phone-proof.ts';
import { SecondFactor } from '../services/auth/second-factor.ts';
import { SignIn } from '../services/auth/sign-in.ts';
import type { SessionService } from '../services/auth/sessions.ts';
import { TenantDirectory } from '../services/tenancy/directory.ts';
import { invitationSender } from '../services/tenancy/invitation-delivery.ts';
import { teamInvitations } from '../services/tenancy/invitations.ts';
import { InvitationLinks } from '../services/tenancy/invitation-links.ts';
import { Onboarding } from '../services/tenancy/onboarding.ts';
import { AccountSettings } from '../services/tenancy/settings.ts';
import { TeamDirectory } from '../services/tenancy/team.ts';
import { RoleManagement } from '../services/tenancy/roles.ts';
import { Memberships } from '../services/tenancy/members.ts';
import { StorageService } from '../services/documents/settings.ts';
import { pushState, registerPush } from '../services/messaging/push.ts';
import { teamMessages } from '../services/messaging/team-messages.ts';
import { confirmPhone, pairPhone, makePhoneLink } from '../services/auth/phone-pairing.ts';
import { phoneStatus, revokePhone } from '../services/auth/phone-devices.ts';
import { answerPhone, pollPhone } from '../services/auth/phone-login.ts';

export function accountServices(services: Services, sessions: SessionService) {
	const push = {
		db: services.db,
		limiter: services.limiter,
		secrets: services.secrets,
		available: () => !!services.config.FCM_SERVICE_ACCOUNT,
	};
	const factor = new SecondFactor(services, sessions);
	const passwords = new Passwords(services, sessions);
	const phoneVerification = {
		db: services.db,
		now: services.now,
		limiter: services.limiter,
		verifyProof: verifyPhoneProof,
	};
	const authentication = new SignIn(services, sessions);
	return {
		registration: new Registration(services, sessions),
		login: {
			signIn: authentication.signIn.bind(authentication),
			pollPhone: pollPhone.bind(null, services, sessions),
			confirmTwoFactor: factor.confirmTwoFactor.bind(factor),
		},
		passwordReset: {
			request: passwords.requestPasswordReset.bind(passwords),
			reset: passwords.resetPassword.bind(passwords),
		},
		signOut: {
			revokeFamily: sessions.revokeFamily,
			revokeByToken: sessions.revokeByToken,
		},
		refreshSession: sessions.refresh,
		devices: {
			list: sessions.list,
			revokeFamily: sessions.revokeFamily,
			switchTenant: sessions.switchTenant,
		},
		security: {
			changePassword: passwords.changePassword.bind(passwords),
			setUpTwoFactor: factor.setUpTwoFactor.bind(factor),
			enableTwoFactor: factor.enableTwoFactor.bind(factor),
			disableTwoFactor: factor.disableTwoFactor.bind(factor),
		},
		phones: {
			status: phoneStatus.bind(null, services),
			start: makePhoneLink.bind(null, services, factor),
			pair: pairPhone.bind(null, phoneVerification),
			confirm: confirmPhone.bind(null, phoneVerification),
			answer: answerPhone.bind(null, phoneVerification),
			revoke: revokePhone.bind(null, services, sessions),
		},
		directory: new TenantDirectory(services),
		invitations: teamInvitations(services, invitationSender(services)),
		invitationLinks: new InvitationLinks(services, sessions),
		onboarding: new Onboarding(services),
		settings: new AccountSettings(services),
		team: new TeamDirectory(services),
		roles: new RoleManagement(services),
		members: new Memberships(services),
		storage: new StorageService(services),
		pushState: pushState.bind(null, push),
		registerPush: registerPush.bind(null, push),
		teamMessages: teamMessages(services),
	};
}
