# 7. Non-Functional Requirements

## Access Control
- All sensitive pages enforce role checks; unauthorized access returns a clear message
- Public pages (competition list, competitor list, results, video streams, info pages) require no login
- Registering competitors requires signing in
- Permissions follow the [permission matrix](2-roles-and-permissions.md#27-permission-matrix); security-relevant changes are written to the [audit log](2-roles-and-permissions.md#28-audit-log)

## Data Integrity
- Registration records are never hard-deleted (withdrawn and removed entries keep their status); personal data in them can still be erased under GDPR (§4.14)
- Each individual has exactly one Person; duplicates are detected on creation and merged through admin review
- Migration from the current system must match existing competitors, referees and users into Persons (using SuomiSport IDs where available), with a manual review queue for uncertain matches
- Migration converts existing info pages to blocks where possible; content that cannot be converted becomes a single text block with unsafe code removed. Files are migrated as-is, and old page and file addresses redirect to the new ones
- Competition records are retained indefinitely as historical records
- The match history database can be fully regenerated from stored JudoShiai uploads and result files; result files from the current system must be migrated and kept for this purpose

## Accessibility
- The whole service meets **WCAG 2.2 level AA**: usable with keyboard and screen readers, sufficient contrast, usable when text is enlarged
- An accessibility statement is published
- Accessibility is checked with automated tests on every change
- Whether accessibility legislation formally applies to Judoliitto is to be confirmed (Q19); the AA target applies regardless

## Performance
- User numbers are small; peak load and capacity are not design drivers
- Public pages feel fast on a mobile phone over a 4G connection: main content visible within 2.5 s, response to a tap within 200 ms, no layout jumps while loading
- Background jobs (SuomiSport sync, emails, reminders) must not block the UI

## Availability, Backup & Recovery
- Availability target: **99.5% per month**
- No planned maintenance on competition weekends or on registration deadline days (a working practice for the developers, not an automated block — Q53)
- Recovery point objective (maximum data loss): **1 hour**; recovery time objective (back online): **4 hours**
- Backups are encrypted, stored in a second location, kept for **30 days**, and a restore is tested every quarter
- Match history is regenerable from source files (not critical to back up separately)

## Security
- The system is built and verified against **OWASP ASVS level 2**
- All traffic is encrypted (HTTPS only, HSTS); a strict Content Security Policy is enforced — no user-supplied code or HTML is executed anywhere
- Rate limiting on sign-in, one-time codes and one-click email links
- Dependencies are scanned automatically; secrets are never stored in code
- A penetration test is carried out before launch
- A public contact for reporting security issues is published (e.g. `security.txt`)

## Privacy by Design
- All data and services are hosted within the **EU/EEA**
- Data processing agreements are in place with all service providers
- A **data protection impact assessment (DPIA)** is completed before launch (the system processes children's data)
- Application logs contain as little personal data as possible and have a limited retention period

## Usage Analytics
**Why:** The volunteer team needs basic usage data to decide what to improve — not to profile users.

- Analytics is introduced in levels, each adding to the previous one:
  - **Level 0 — server metrics (from launch):** requests per page and API operation, errors, response times, daily counts of registrations and sign-ins, browser and device share; from the service's own logs and database, with nothing running in the browser
  - **Level 1 — cookie-less page analytics (beta):** page views, daily unique visitors counted without identifying anyone, referrers, device type, country, language and page load speed
  - **Level 2 — product events and funnels (later):** named events in key flows (e.g. registration started → category chosen → submitted; sign-in method chosen); the list of events is part of the specification
  - **Per-user analytics is not used:** no persistent user identifiers, cohorts or session recordings
- No personal data in analytics, including record identifiers: addresses are reported as route patterns (e.g. `/persons/:id`)
- No cookies or browser storage for analytics, so no consent banner is needed
- Analytics data is processed in the EU/EEA and reported only in aggregate
- Sign-in, GDPR and admin pages are counted as page views only, without events
- The analytics tool is chosen in an architecture decision (ADR)

## Monitoring & Operations
- Error tracking, and uptime monitoring with alerts to whoever operates the system (Q18); Maintainers (§2.2) receive technical alerts
- Logs are structured and contain no personal data beyond record identifiers, so that they can later be shown on the system status page (§4.20, on hold)
- Background jobs (SuomiSport sync, emails, reminders) are visible and failures alert the operator
- Outgoing email is configured for deliverability (SPF, DKIM, DMARC) and bounces are handled
- Infrastructure is defined as code; deployments are automated; a staging environment uses sample data only (never copies of production data)

## Cost & Hosting Model
- The system aims to **minimize fixed costs**: prefer managed, **usage-based services** (e.g. serverless compute, managed databases and storage that scale to near zero) over always-on servers
- Operational effort must stay low enough for a volunteer-run organization — no servers to patch or maintain by hand

## Maintainability
- Automated tests and a build-and-test pipeline run on every change
- Operations documentation covers deployment, backups/restore, and common admin tasks

## Browser Support
- Latest two versions of Chrome, Edge, Firefox and Safari, on desktop and mobile (iOS and Android). Internet Explorer is not supported

## Internationalization
- See [§4.15 Language Support](4.15-language-support.md)
