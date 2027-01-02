import { contrast } from '@clinks/mail-layout/layout';
import { translate } from '../../i18n.ts';
import type { MailMessage } from '../ports/mail.ts';

export interface InvitationAddress {
	street: string;
	houseNumber: string;
	zip: string;
	city: string;
}

interface InvitationMail {
	tenant: string;
	role: string;
	link: string;
	locale: 'de-CH' | 'en-US';
	logo: string | null;
	brandColor?: string | null;
	address?: InvitationAddress | null;
	firstName?: string;
	description?: string;
}

const DEFAULT_ACCENT = '#0f766e';
const INK = '#16201c';
const BODY = '#33423c';
const MUTED = '#5a6b64';

function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function safeAccent(color: string | null | undefined): string {
	return color && /^#[0-9a-f]{6}$/i.test(color) ? color : DEFAULT_ACCENT;
}

function formatAddressLines(address: InvitationAddress | null | undefined): string[] {
	if (!address) return [];
	const line1 = `${address.street} ${address.houseNumber}`.trim();
	const line2 = `${address.zip} ${address.city}`.trim();
	return [line1, line2].filter(Boolean);
}

export function invitationMail(input: InvitationMail): Omit<MailMessage, 'to'> {
	const { tenant, link, role, locale, logo, firstName, address } = input;
	const accent = safeAccent(input.brandColor);
	const onAccent = contrast(accent, '#ffffff') >= 4.5 ? '#ffffff' : '#1f2328';

	const subject = translate(locale, 'mail.invite.subject', { tenant });
	const preheader = translate(locale, 'mail.invite.preheader', { tenant, role });
	const eyebrow = translate(locale, 'mail.invite.eyebrow');
	const heading = translate(locale, 'mail.invite.heading', { tenant });
	const greeting = firstName
		? translate(locale, 'mail.invite.greeting_named', { name: firstName })
		: translate(locale, 'mail.invite.greeting');
	const body = input.description ?? translate(locale, 'mail.invite.body', { tenant, role });
	const labelWorkspace = translate(locale, 'mail.invite.label_workspace');
	const labelRole = translate(locale, 'mail.invite.label_role');
	const labelValidity = translate(locale, 'mail.invite.label_validity');
	const validityValue = translate(locale, 'mail.invite.validity_value');
	const action = translate(locale, 'ui.accept_invitation');
	const stepsHeading = translate(locale, 'mail.invite.steps_heading');
	const steps = [
		translate(locale, 'mail.invite.step_open'),
		translate(locale, 'mail.invite.step_setup'),
		translate(locale, 'mail.invite.step_start', { tenant }),
	];
	const fallback = translate(locale, 'mail.invite.fallback');
	const expiry = translate(locale, 'mail.invite.expiry');
	const securityNote = translate(locale, 'mail.invite.security_note');
	const footer = translate(locale, 'mail.invite.footer', { tenant });
	const addressLines = formatAddressLines(address);

	const image = logo?.match(/^data:image\/(png|jpeg);base64,([a-z0-9+/=]+)$/i);
	const attachments = image
		? [
				{
					filename: `logo.${image[1].toLowerCase()}`,
					content: Buffer.from(image[2], 'base64'),
					contentType: `image/${image[1].toLowerCase()}`,
					cid: 'tenant-logo@clinks',
				},
			]
		: [];

	const brand = image
		? `<img src="cid:tenant-logo@clinks" alt="${escapeHtml(tenant)}" style="display:block;max-width:160px;max-height:44px;width:auto;height:auto;border:0">`
		: `<span style="font:700 18px/1.25 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};letter-spacing:-0.01em">${escapeHtml(tenant)}</span>`;

	const stepsHtml = steps
		.map(
			(step, index) => `<tr>
				<td valign="top" width="30" style="padding:0 10px ${index === steps.length - 1 ? '0' : '10px'} 0">
					<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="22" height="22" align="center" valign="middle" bgcolor="#eef3f1" style="width:22px;height:22px;border-radius:999px;font:700 12px/22px -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${accent}">${index + 1}</td></tr></table>
				</td>
				<td valign="top" style="padding:2px 0 ${index === steps.length - 1 ? '0' : '10px'};font:14px/1.45 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${BODY}">${escapeHtml(step)}</td>
			</tr>`,
		)
		.join('');

	const addressHtml = addressLines.length
		? `<p style="margin:0 0 6px;color:${MUTED}">${addressLines.map(escapeHtml).join(' · ')}</p>`
		: '';

	const escapedLink = escapeHtml(link);

	const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f6f5;-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f5">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #e2e8e5;border-top:4px solid ${accent};border-radius:12px;overflow:hidden;text-align:left">
<tr>
<td style="padding:24px 32px 20px;border-bottom:1px solid #edf1ef">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr>
<td valign="middle">${brand}</td>
<td valign="middle" align="right" style="padding-left:12px;white-space:nowrap">
<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#f1f5f3;border:1px solid #e2e8e5;font:600 11px/1 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;letter-spacing:0.04em;text-transform:uppercase;color:${MUTED}">CLinks</span>
</td>
</tr>
</table>
</td>
</tr>
<tr>
<td style="padding:32px 32px 28px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<p style="margin:0 0 8px;font:700 12px/1.2 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;letter-spacing:0.06em;text-transform:uppercase;color:${accent}">${escapeHtml(eyebrow)}</p>
<h1 style="margin:0 0 20px;font:700 26px/1.2 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;letter-spacing:-0.02em;color:${INK}">${escapeHtml(heading)}</h1>
<p style="margin:0 0 12px;font:600 16px/1.5 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK}">${escapeHtml(greeting)},</p>
<p style="margin:0 0 24px;font:15px/1.6 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${BODY}">${escapeHtml(body)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:#f7f9f8;border:1px solid #e4eae7;border-radius:8px">
<tr>
<td style="padding:12px 16px;border-bottom:1px solid #e8eeeb;font:13px/1.4 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED}" width="38%">${escapeHtml(labelWorkspace)}</td>
<td style="padding:12px 16px;border-bottom:1px solid #e8eeeb;font:600 14px/1.4 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK}" align="right">${escapeHtml(tenant)}</td>
</tr>
<tr>
<td style="padding:12px 16px;border-bottom:1px solid #e8eeeb;font:13px/1.4 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED}">${escapeHtml(labelRole)}</td>
<td style="padding:12px 16px;border-bottom:1px solid #e8eeeb" align="right"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#e8f2ef;font:600 12px/1.3 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${accent}">${escapeHtml(role)}</span></td>
</tr>
<tr>
<td style="padding:12px 16px;font:13px/1.4 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED}">${escapeHtml(labelValidity)}</td>
<td style="padding:12px 16px;font:600 13px/1.4 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK}" align="right">${escapeHtml(validityValue)}</td>
</tr>
</table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px">
<tr>
<td bgcolor="${accent}" style="border-radius:8px;background:${accent}">
<a href="${escapedLink}" style="display:inline-block;padding:14px 26px;font:600 15px/1.2 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${onAccent};text-decoration:none;border-radius:8px">${escapeHtml(action)}</a>
</td>
</tr>
</table>
<div style="border-top:1px solid #edf1ef;padding-top:22px;margin-bottom:24px">
<p style="margin:0 0 14px;font:600 13px/1.4 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK}">${escapeHtml(stepsHeading)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stepsHtml}</table>
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;background:#f7f9f8;border:1px solid #e4eae7;border-radius:8px">
<tr>
<td style="padding:12px 14px;font:12px/1.5 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED}">
<div style="margin-bottom:4px">${escapeHtml(fallback)}</div>
<a href="${escapedLink}" style="color:${accent};text-decoration:underline;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px">${escapedLink}</a>
</td>
</tr>
</table>
<p style="margin:0 0 6px;font:12px/1.55 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED}">${escapeHtml(expiry)}</p>
<p style="margin:0;font:12px/1.55 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED}">${escapeHtml(securityNote)}</p>
</td>
</tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px">
<tr>
<td style="padding:18px 24px 0;text-align:center;font:12px/1.5 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${MUTED}">
${addressHtml}
<p style="margin:0;color:${MUTED}">${escapeHtml(footer)}</p>
</td>
</tr>
</table>
</td></tr>
</table>
</body>
</html>
`;

	const textParts = [
		`${heading}\n${'='.repeat(Math.min(heading.length, 48))}`,
		`${greeting},`,
		body,
		`${labelWorkspace}: ${tenant}\n${labelRole}: ${role}\n${labelValidity}: ${validityValue}`,
		`${action}:\n${link}`,
		`${stepsHeading}\n${steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}`,
		`${fallback}\n${link}`,
		`${expiry}\n${securityNote}`,
		['--', ...addressLines, footer].join('\n'),
	];

	return {
		subject,
		html,
		text: `${textParts.join('\n\n')}\n`,
		attachments,
	};
}
