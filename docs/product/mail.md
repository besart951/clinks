# Mail: senders, business mail, newsletter and reminders

Goal: a workspace sends business mail (invoices, reminders, appointments), personal one-to-one mail and newsletters
from its own addresses, sees replies at the contact, and stays deliverable and lawful. Planned with the owner on
27.11.2026, decisions below. Written so the whole plan can be built in one go, phase by phase, one PR per phase. Not
legal advice: the legal points are what the plan assumes and should be checked before go-live.

## Decisions (owner, 27.11.2026)

| Topic                   | Decision                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Sending from own domain | SMTP relay of an EU provider; CLinks holds one DKIM key per domain and signs itself, so the provider can be swapped |
| Newsletter              | Now, complete: double opt-in form, consent on the contact, one-click unsubscribe, suppression list, own subdomain   |
| Incoming mail           | Filing address per workspace (BCC or forward); mails land at the matching contact. No mailbox sync (M365/Google)    |
| Appointment reminders   | Mail now; an SMS interface is prepared, the provider follows later                                                  |

## Today

- One SMTP account (`SMTP_URL`, `MAIL_FROM`, Infomaniak in production, Mailpit locally) sends sign-in codes,
  invitations, plan notices and, since the invoicing plan, invoices and reminders: from `no-reply@clinks.ch` with the
  workspace's name as display name and `Reply-To` from Settings › Rechnungen. Sending happens inside the request
  (`services/invoices.ts deliver`); there is no queue, no retry and no bounce handling.
- The mail module (inbox, sent, drafts, archive, templates, campaigns with draft → review → approved → scheduled →
  sent) is internal only: nothing leaves CLinks, nothing comes in. Campaign `stats` exist but nothing fills them.
- Contacts have one `email`, `tags` and no consent fields. Users have notification preferences, no signature.

## Legal and technical frame

| Topic                  | What applies                                                                                                                     | What CLinks does                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Mass advertising mail  | UWG Art. 3 Abs. 1 lit. o: prior consent, or existing customers for similar offers, always with a simple opt-out; correct sender  | Newsletter only to contacts with recorded consent; sender = workspace; unsubscribe in every mail           |
| Proof of consent       | nDSG: lawful, transparent, proportionate; the workspace must be able to show consent                                             | Double opt-in; consent stored with date, source, IP hash and the confirmed text                            |
| Health data            | That someone is a patient is itself health data (nDSG Art. 5 lit. c); professional secrecy (StGB 321)                            | No automatic audience from patient status; reminders name only workspace, date and time, never the service |
| Processor and transfer | nDSG Art. 9 (processor agreement), Art. 16 (EU counts as adequate)                                                               | Relay provider in the EU/CH, processor agreement listed as go-live step                                    |
| Bulk sender rules      | Gmail/Yahoo (since 2024): SPF and DKIM, DMARC aligned with the From domain, one-click unsubscribe (RFC 8058), low complaint rate | Domain check before use; `List-Unsubscribe` + `List-Unsubscribe-Post`; newsletter on its own subdomain     |
| Reputation             | Complaints about newsletters must not hurt invoices                                                                              | Separate sender domains per purpose, suppression list per workspace, throttling                            |
| Tracking               | Open and click tracking needs a basis and is unpopular                                                                           | No tracking pixels and no link rewriting; stats are recipients, delivered, bounced, unsubscribed           |

## Architecture

```
API request ─┐                            ┌─ MailTransport ── relay (prod) / Mailpit (dev)
             ├─► mail_outbox (same tx) ──►│   signs DKIM per sender domain, sets Return-Path for bounces
worker tick ─┘   claim → send → status    └─ SmsTransport ─── none (prepared)

InboundSource (IMAP prod / Mailpit API dev) ──► InboundRouter ──► filing address → mails (inbox) at the contact
                                                                 bounce address  → outbox status + suppression
```

- **Outbox**: every mail of a workspace is written to `mail_outbox` in the transaction that causes it; a worker in the
  API process sends it. Sign-in codes and invitations stay direct (latency, no workspace).
- **Worker**: `MailWorker` ticks every 5 s when `MAIL_WORKER=on` (one instance in production). It claims rows through
  `claim_mail_outbox(limit)` (SECURITY DEFINER, `FOR UPDATE SKIP LOCKED`, returns id and tenant), then sends each in
  `inScope(tenant)`. Retries with backoff (1 min, 5 min, 30 min, 2 h, 6 h), then `failed`. Throttle per workspace and
  globally from config (`MAIL_RATE_PER_SECOND`, default 5). The same tick schedules due campaigns, due appointment
  reminders and polls the inbound source.
- **Transport**: `MailTransport.send(message, signing)`; `relayTransport(SMTP_RELAY_URL)` uses nodemailer with
  `dkim: { domainName, keySelector, privateKey }` from the sender's domain. Without a verified domain the platform
  sender (`MAIL_FROM`) is used, as today. `MemoryTransport` for tests.
- **Return-Path (VERP)**: `b-<outbox id short>@in.clinks.ch`; bounces come back through the inbound source and mark
  the row `bounced` and suppress the address after a hard bounce (5.x.x) or three soft ones.
- **Inbound**: one catch-all mailbox on `in.clinks.ch` (`INBOUND_IMAP_URL`), read with `imapflow`; locally the
  Mailpit REST API. Each workspace has a random filing address `ablage-<10 chars>@in.clinks.ch`.
- **HTML layout**: one accessible template (logo, brand colour, 600 px, system fonts, dark-mode safe colours, text
  alternative always included), signature block, footer with the workspace's address; newsletters add the unsubscribe
  line. Built in `@clinks/mail-layout` (pure functions, used by API and demo).
- **Demo (mock)**: the same rules in the browser: outbox rows are «sent» at once into Mail › Gesendet, public pages
  (opt-in, confirm, unsubscribe) work locally, the filing address accepts a pasted `.eml` for testing.

## Data model (migrations 0022 ff.)

| Table (schema)                     | Purpose                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mail_domains`                     | Domain, purpose (`business` / `newsletter`), status (`pending` / `verified` / `failing`), DKIM selector and public key, last check and its result per record                                                                                                                                                                                                                                   |
| `auth.mail_domain_keys`            | DKIM private key per domain, encrypted with `SecretBox` (never synced, never exported)                                                                                                                                                                                                                                                                                                         |
| `mail_senders`                     | Address, display name, kind (`business` / `personal` / `newsletter`), `user_id` for personal ones, reply-to, default flag per kind; address must be on a verified domain of the right purpose                                                                                                                                                                                                  |
| `mail_outbox`                      | Tenant, kind (`invoice` / `reminder` / `appointment` / `personal` / `campaign` / `optin` / `system`), sender, to, subject, text, html, attachments (document ids), headers, links (contact, invoice send, campaign, mail row), status (`queued` / `sent` / `bounced` / `failed` / `suppressed`), attempts, error, message id (`<outbox id@clinks.ch>`); due time and lock in `auth.mail_queue` |
| `mail_suppressions`                | Tenant, address (lower case), reason (`unsubscribed` / `bounced` / `complaint` / `manual`), scope (`newsletter` / `all`), since                                                                                                                                                                                                                                                                |
| `mail_inbound_addresses`           | Tenant, local part of the filing address, active                                                                                                                                                                                                                                                                                                                                               |
| `newsletter_forms`                 | Tenant, public token (`<workspace base32>-<random>`, so the page finds its workspace without a cross-tenant lookup), title, intro, tags given on confirmation, consent text, active                                                                                                                                                                                                            |
| `newsletter_requests`              | A sign-up waiting for its link (one-time token `newsletter_optin`, 7 days): name, address, IP hash. Nothing reaches the contacts before confirmation; expired requests are deleted                                                                                                                                                                                                             |
| `newsletter_consents`              | Append-only proof per contact and normalized email (SELECT and INSERT only): status (`subscribed` / `unsubscribed`), source (`form` / `manual` / `import` / `unsubscribe_link` / `bounce`), consent text, note, IP hash, who, campaign of an unsubscribe. New unsubscribe links authenticate and encrypt the original address. Legacy signed links use the matching campaign outbox recipient  |
| `contacts` (synced, new cols)      | `newsletter` (server-set: `none` / `pending` / `subscribed` / `unsubscribed`), `reminders` (null = on), `mobile` (for SMS later); both nullable like the other optional fields                                                                                                                                                                                                                 |
| `users` (new col)                  | `mail_signature` (plain text, max 1000)                                                                                                                                                                                                                                                                                                                                                        |
| `appointments` (synced, new col)   | `reminded_at` (server-set; cleared when the start moves); due reminders in `auth.appointment_reminders`                                                                                                                                                                                                                                                                                        |
| `invoice_sends` (new cols)         | `outbox_id`, `delivery` (`queued` / `sent` / `bounced` / `failed`) so the invoice log shows delivery                                                                                                                                                                                                                                                                                           |
| `campaigns` (synced, changed)      | `status`, `scheduled_at`, `sent_at`, `approved_by`, new `submitted_by` and `stats` (recipients, sent, bounced, unsubscribes; no opens or clicks) are server-set; `auth.campaign_queue` holds due campaigns for the worker                                                                                                                                                                      |
| `tenants.appointment_mail` (jsonb) | `confirmation`, `reminder`, `hoursBefore` (default 24), own `text`, `spitexVisits` — all off by default                                                                                                                                                                                                                                                                                        |

All tenant tables with RLS like the others; `mail_outbox` and `newsletter_consents` are not synced (REST), the send
state the UI needs comes through REST.

## Phases

### 1 · Outbox, transport and layout

- [x] `mail_outbox` (RLS) and `auth.mail_queue` (ids across workspaces, never published); `MailWorker` claims due rows
      with `FOR UPDATE SKIP LOCKED`, sends each in its workspace's scope, retries temporary failures after 1, 5, 30,
      120 and 360 minutes, ends on a permanent refusal (5xx) or a mismatching archived file; `MAIL_WORKER` and
      `MAIL_RATE_PER_SECOND` in config and the env examples. The relay (`SMTP_RELAY_URL`) and its `ops:check` come
      with the sender domains in phase 2.
- [x] `@clinks/mail-layout` renders HTML + text from a typed model (paragraphs, buttons, signature, footer,
      unsubscribe); button text switches to dark on light brand colours (WCAG contrast).
- [x] Invoices and reminders go through the outbox in the transaction that logs them; attachments are read when
      sending and checked against the archive's SHA-256. The send log shows «Wird gesendet …», «Unzustellbar» or
      «Nicht gesendet» and follows the outbox for half a minute. Invoice mail code split into `invoice-mail.ts`
      (context, composition) and `invoice-links.ts` (recipient side); permission scope shared (`withPermission`).
- [x] Plan notices go through the outbox in the upload's transaction (kind `system`, platform sender); the
      after-commit sending is gone.
- [x] Tests: layout (escaping, text form, contrast), outbox (layout and message id, retry and backoff, permanent
      failure, two workers, checksum), invoice mails without health data and with the link button.

### 2 · Domains and senders

- [x] Settings › E-Mail (`settings.manage`): add a domain and its purpose; CLinks creates the DKIM key (RSA 2048,
      selector `clinks-<6 hex>`, private half sealed with `SecretBox` in `auth.mail_domain_keys`) and shows the TXT
      records with copy buttons: SPF `include:` of `MAIL_SPF_INCLUDE` (default `_spf.clinks.ch`, which CLinks points
      at the relay), DKIM on `<selector>._domainkey`, DMARC `p=none` to start.
- [x] «Prüfen» resolves the records (resolver injected in tests) and shows each as found / missing with what DNS
      answered; before sending, the worker re-checks a domain verified more than 24 h ago and on failure marks it
      `failing`, notifies admins in the app and sends from the platform address instead.
- [x] Senders: business (default one used by invoices and reminders), personal (per member), newsletter (only on a
      newsletter domain). Reply-to per sender; without a business sender invoices keep using «Antworten an».
- [x] Personal signature in the profile; business signature per sender, appended by the outbox.
- [x] `SMTP_RELAY_URL`, `MAIL_SPF_INCLUDE` in config and env examples; `ops:check` checks the relay login and the
      SPF collection record. Demo: «Prüfen» takes the records as published.
- [x] Tests: DNS judgement (missing, wrong, existing SPF with the include), records, DKIM key pair matches the
      published key, invoice via relay from the sender with signature, fallback and admin notice when failing,
      domain removal only without senders; e2e: domain → check → sender → invoice from it.

### 3 · Inbound: filing address and bounces

- [x] `InboundSource` (IMAP with `imapflow`, Mailpit API in development, memory in tests) and `InboundMail`: mail to
      a filing address is parsed (`mailparser`) and filed in `mails`: from a member or sender of the workspace (BCC)
      under «Gesendet» at the recipient's contact, otherwise in the inbox at the sender's contact; attachments become
      documents at the contact (folder «E-Mail-Ablage»); the Message-ID keeps a mail from being filed twice.
- [x] Bounces: every outbox mail has its own Return-Path `b-<outbox>-<workspace>@in.clinks.ch` (base32, no lookup
      across workspaces). A hard bounce (5.x.x) marks the mail `bounced` (outbox, send log and the copy at the contact)
      and blocks the address (`mail_suppressions`, scope `all`); later mail to it is `suppressed`. Soft bounces
      change nothing.
- [x] Mail to a contact sent through the outbox is filed under «Gesendet» at that contact with its delivery
      (`mails.message_id`, `mails.delivery`, server-set), so the contact page and the mail module show
      «Unzustellbar»; one `DeliveryNote` for invoices, contacts and mail.
- [x] Settings › E-Mail shows the filing address with copy button and how-to (BCC, forwarding); «Neue Adresse»
      replaces it. Demo: shows the address, nothing arrives.
- [x] Guards: messages over 10 MB are not filed, unknown local parts are dropped, every handled message leaves the
      mailbox. BCC copies need `Delivered-To`/`X-Original-To` from the receiving server (ops check).
- [x] Tests: address rotation, inbox filing with attachment and dedupe, BCC under «Gesendet», unknown address,
      soft and hard bounce, suppressed follow-up mail.

### 4 · The mail module sends for real

- [x] Compose: choose sender (own personal one, business ones the role may use, else the platform address in the
      caller's name with Reply-To to them), to contacts or addresses (each gets a mail of their own), template with
      placeholders (`{vorname}`, `{nachname}`, `{firma}`, `{anrede}`, filled per recipient by the server), up to five
      attachments from Dokumente; «Senden» (`POST /mail/send`) enqueues, each mail appears in Gesendet with its
      delivery state.
- [x] Drafts stay internal and are removed once sent; a sync upload cannot file a new row or a draft under Gesendet.
      Replies (`Antworten`) from a filed inbound mail set `In-Reply-To`/`References`.
- [x] Permissions: `mail.write` sends from the own personal sender; using a business sender needs `mail.business`
      (new; administrators and the demo's «Empfang» role have it); newsletter senders are refused; audit `mail.sent`.
- [x] Limit per workspace and day (`MAIL_DAILY_LIMIT`, default 500 personal/business mails), counted under a lock so
      parallel sends cannot pass it; error «Tageslimit erreicht».
- [x] Tests: placeholders (domain), sending with threading, attachments and draft removal, permission matrix, limit
      with parallel sends, sync guard (integration), template to two recipients with attachment (e2e on the demo).
      Suppressed addresses are reported back per recipient (`suppressed`) and shown as a warning.

### 5 · Newsletter

- One active newsletter address is stored per contact. Double opt-in confirms exactly the submitted address.
  Manual consent selects a specific contact point. Removing that address stops deliveries, including queued retries.
  An unsubscribe suppresses the original destination for the workspace and leaves an active consent to a different
  address intact. Legacy records infer their historical address from the primary email at migration time (oldest
  point and stable ID break ties). A legacy subscription with no stored address uses the general contact email.
- [x] Consent: contact page shows newsletter status with history; «Einwilligung erfassen» (manual, note required)
      and «Abmelden»; import of consents (pasted list or CSV content, note required) with source `import`, for
      existing contacts only (unknown addresses are reported back).
- [x] Sign-up form: public page `#/newsletter/<form token>` (name, e-mail, consent text, honeypot, rate limit per
      IP) → confirmation mail (kind `optin`) → `#/newsletter/confirm/<token>` subscribes, adds the tags and records the
      consent with the text shown; unconfirmed requests are deleted after 7 days. Link and QR code in Settings ›
      E-Mail.
- [x] Unsubscribe: `#/unsubscribe/<token>` page (opening changes nothing; one click, then an optional reason),
      `List-Unsubscribe` with the HTTPS link on the API (`API_ORIGIN`) and `List-Unsubscribe-Post:
List-Unsubscribe=One-Click`; `POST /mail/unsubscribe/<token>` suppresses scope `newsletter` and sets the contact
      `unsubscribed`; a browser opening that URL is redirected to the page.
- [x] Campaigns: audience = tag ∩ `subscribed` − suppressed, shown as a count before sending; review → approve
      needs a second person when the workspace has more than one `mail.write` member; content is frozen after
      approval (sync refuses edits; withdraw to draft first); «Planen» at a time or «Jetzt senden»; the worker
      expands the audience at send time into outbox rows (throttled by the outbox), then `stats` follow delivery:
      recipients, sent, bounced, unsubscribed (opens and clicks are gone from the UI). Test mail to oneself.
      Physio/Spitex: a notice that patient status is health data and only consenting contacts are reached.
- [x] Tests: double opt-in round trip, honeypot, expiry, manual consent and import, unsubscribe via RFC 8058 POST
      (idempotent, tampered token refused, GET redirects), audience arithmetic, approval rule, frozen content,
      headers present, no tracking pixel or other links in the HTML (integration); the whole path on the demo and
      against the API with Mailpit (e2e).

### 6 · Appointment confirmations and reminders

- [x] Settings › E-Mail › Termine: confirmation on create/move (on/off), reminder N hours before (default 24, off by
      default), own text; per contact «Terminmails» on/off (contact page) and the contact's language for the mail.
- [x] Every saved appointment (sync write, not imports) updates its reminder in `auth.appointment_reminders`; the
      worker sends due ones through the outbox (business sender) and sets `reminded_at`, checking again at sending
      (contact turned reminders off, cancelled, moved). Moving clears `reminded_at` and confirms again; changing the
      settings puts upcoming appointments on the new schedule. Content: workspace, date, time (workspace time zone),
      address of the practice, own text, «Termin absagen? Antworten Sie auf diese Mail» — never title, service,
      notes or diagnosis. Spitex visits only when turned on, with the arrival window, once their week is released;
      they get no confirmations (the plan is a draft until released).
- [x] `SmsTransport` interface with `none` (`apps/api/src/sms.ts`); `contacts.mobile`; the channel choice shows SMS
      disabled («SMS (folgt)»).
- [x] Tests: due time across the change to summer time and local formatting (domain), confirmation content without
      service/notes, move resets and requeues, sent once, cancelled and opted-out skipped, Spitex window and release,
      settings off removes reminders (integration); settings and contact switch (e2e).

### 7 · Go-live check

- [x] e2e on the demo: domain setup screen, compose and send, newsletter sign-up → confirm → campaign (second
      approver) → unsubscribe page, appointment-mail settings and the contact switch. e2e against the API with
      Mailpit: invoice through the outbox with delivery `sent`, newsletter double opt-in, campaign and a mail app's
      RFC 8058 POST. The demo sends nothing, so reminders in Gesendet and bounces are covered by the integration
      tests (CI has no inbound mailbox); filing is tested with raw messages there too.
- [x] Side effects: data export (`GET /mail/export`: domains without keys, senders, forms, consents, suppressions,
      outbox as a log without bodies; the demo's export leaves out sign-up tokens), account deletion (personal senders
      go with the user, the signature is on the user), role templates (Physio reception and Spitex planning write
      mail with `mail.business`), search and notifications unchanged (campaign review notice exists), Flutter
      OpenAPI regenerated.
- [x] Retention: outbox bodies, attachments and headers cleared after 90 days, rows deleted after two years, per
      workspace once a day (`auth.mail_retention`, the hourly prune timer); filed copies under Gesendet are the
      workspace's mailbox and stay; inbound raw messages are never kept.
- [x] Ops ([livegang.md](../ops/livegang.md)): relay account and processor agreement, SPF/DKIM/DMARC for `clinks.ch`,
      `_spf.clinks.ch`, `in.clinks.ch` MX and catch-all mailbox, `API_ORIGIN`, `MAIL_WORKER` on exactly one instance,
      limits, a probe to Gmail/Outlook; `monitor.sh` alerts on > 1 % failed per hour and on a stalled queue.
- [ ] Owner: choose the relay provider (EU/CH, SMTP relay allowing own DKIM per customer domain, bounce via
      Return-Path) and the per-plan mail limits; have consent and reminder texts checked.

## Out of scope (later)

- Mailbox sync with Microsoft 365, Google or IMAP per person (needs app approvals and OAuth review).
- SMS provider (interface ready), WhatsApp.
- Open/click tracking, A/B tests, automations (drip campaigns), dedicated IP.
- Online booking for clients (fits the reminders; own plan).
