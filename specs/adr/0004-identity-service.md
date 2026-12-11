# ADR-0004: Identity service (sign-in)

| | |
|---|---|
| **Status** | Accepted (11.12.2026): Cognito Essentials behind Judokisa's own sign-in screens; email one-time code in the first version |
| **Date** | 11.12.2026 |
| **Decider** | Markus Paasovaara |
| **Depends on** | ADR-0002 (AWS eu-north-1, accepted) |

## Context

The identity service proves *who* is signing in and issues tokens. **Authorization stays in Judokisa's backend** (architecture.md, authorization.md): roles, delegations, age rules and app permission levels are never stored in or decided by the identity service.

Requirements (§4.14, §4.16, §4.19, §7):

- Sign-in with an **email one-time code or magic link**, **passkeys**, **Google, Apple, Microsoft**; no passwords and no password reset
- Email verified before use; **sign-ins with the same verified email belong to the same account**
- A guardian can create a login for a child; under-13s cannot sign up themselves
- Blacklist blocks sign-in; rate limits on sign-in and one-time codes
- Finnish and English, WCAG 2.2 AA on every sign-in screen
- A **stable account identifier that is never reused**; standard OpenID Connect
- **Later, not in the first implementation:** "Sign in with Judokisa" — Judokisa acting as an OpenID Connect provider for outside apps, with user consent, self-service app registration and club client credentials; possibly a second factor for federation roles (Q40)
- Separate, narrow credentials for one-click referee links and JudoShiai uploads (these are issued by Judokisa's backend, not the identity service)

## Decision drivers

1. Covers the first implementation fully, and does not block the later OpenID Connect provider role.
2. Low running cost.
3. Little security-critical code of our own to maintain.

## Options considered

### A. Amazon Cognito (Essentials tier), with Judokisa's own sign-in screens

- **Covers:** passkeys and email one-time codes natively (choice-based sign-in); Google and Apple as built-in social providers; Microsoft through OpenID Connect federation; MFA available if Q40 requires it later. Free up to 10,000 monthly active users; Judokisa expects a few thousand.
- **Gaps:**
  - **Magic link** is not native; it needs custom authentication Lambda triggers (an AWS sample exists).
  - **Same email, one account:** a Google or Apple sign-in creates a separate Cognito user unless a pre-sign-up trigger links it to the existing one. Only *verified* emails may be linked; Microsoft's email claim is not always verified, and linking on it would allow account takeover.
  - **Outside apps ("Sign in with Judokisa", later):** a Cognito user pool is a standards-compliant OpenID Connect provider (authorize, token and discovery endpoints, signed tokens), so the *protocol* is covered. What it lacks is the layer §4.19 needs around it:
    1. **No consent step.** Cognito's sign-in flow has no "App X wants to read your data — Allow / Deny" screen, and none can be inserted: a Lambda trigger can refuse to issue a token but cannot ask the user anything (no consent screen in AWS docs; gap also described by a vendor — to verify).
    2. **No record of approvals per user and app.** Tokens can be revoked, but the "Connected apps" list (§4.19) must be kept in Judokisa's database.
    3. **No guardian approval for minors.** Under 13, only a guardian may approve an app (§4.19); that is Judokisa's delegation logic and must run before any token is issued.
    4. **App registration is API-based, not self-service.** Our backend could create a Cognito app client per registered app, but there is no standard dynamic client registration, and a per-pool limit on app clients applies (to verify).
    5. **Outside apps would use Cognito's managed login pages**, not Judokisa's own screens: limited styling, Finnish support unconfirmed, and WCAG outside our control.

    None of this matters for the first implementation, where outside apps only read public data. It does mean "Sign in with Judokisa" needs either an approval layer of our own in front of Cognito (our own authorize endpoint and consent screen, issuing our own tokens — a small authorization server we maintain) or a full OpenID Connect provider (option B or C).
  - Managed login pages have limited styling; Finnish support to verify. Building our own screens on Cognito's API avoids both problems and keeps WCAG in our hands.
- **Cost:** ~€0 at expected volume; Microsoft federated users are billed per user after the first 50 a month (small).
- **Maintenance:** AWS-managed, same account and agreement as everything else; a few Lambda triggers to maintain.

### B. Managed EU identity service (e.g. Zitadel Cloud EU, Ory Network)

- **Covers:** passkeys, email codes, social sign-in, and a full OpenID Connect provider — the later outside-app role is closer to built in (consent and app registration to verify per vendor). EU data residency.
- **Cost:** free tiers are small (e.g. 100 daily active users), likely exceeded on competition days; paid tiers reported from ~$29/month (Ory) to ~$100/month (Zitadel Pro) — **€350–1,200/year**, a large share of the board deck's 600–1,900 €/year.
- **Maintenance:** another vendor, contract and data processing agreement; Ory needs us to build the screens.

### C. Self-built on AWS serverless (an open-source OAuth/OpenID Connect library in Lambda)

- **Covers:** anything we build: magic links, account linking, consent, Finnish screens.
- **Cost:** near zero.
- **Maintenance:** we own security-critical code (token signing, key rotation, passkey verification, brute-force protection) under OWASP ASVS level 2 and a penetration test. Serverless libraries found are young (e.g. OpenAuth: passkeys unconfirmed; LiteLogin: pre-1.0). Too much risk for a volunteer team in the first version.

## Comparison

| Criterion | A. Cognito | B. Managed EU IdP | C. Self-built |
|---|---|---|---|
| Passkeys, email code, Google, Apple | Native | Native | Build |
| Microsoft | Via OpenID Connect federation | Native | Build |
| Magic link | Custom triggers | Varies | Build |
| Same-email account linking | Pre-sign-up trigger | Usually native | Build |
| Later: OIDC provider for outside apps | Protocol yes; consent, approvals, guardian rules, self-service registration and own sign-in pages missing | Closer to built in (consent and registration to verify) | Build |
| Cost per year | ~€0 | €350–1,200 | ~€0 |
| Security code we own | Small (triggers) | None | Large |
| Extra vendor | No | Yes | No |

## Recommendation

**A. Cognito Essentials, behind Judokisa's own sign-in screens, with these rules:**

1. **Email one-time code, not magic link, in the first version.** §4.14 says "one-time code *or* magic link"; the code is native and works when the email is opened on another device. Magic link can be added later with custom triggers. *(Accepted with this ADR on 11.12.2026.)*
2. **Judokisa's own account ID is the stable identifier**, stored in our database and mapped to the Cognito user ID. Tokens from Cognito prove identity; everything else refers to our ID. This keeps the identity service replaceable — the main defence against its gaps.
3. **Link sign-in methods only on verified email.** Google and Apple emails count as verified; Microsoft only when the token says so; otherwise the user signs in with an email code first and links Microsoft from their profile.
4. **Our own screens** (Finnish and English, WCAG 2.2 AA) call Cognito's API; no managed login pages.
5. **"Sign in with Judokisa" for outside apps is a later, separate ADR.** Because of rule 2, it can then be met either by putting our own approval layer in front of Cognito (authorize endpoint, consent screen with guardian rules, approval records, our own tokens), or by adding or moving to a full OpenID Connect provider (option B or C) — without changing account IDs.

Why not B now: it solves a problem the first version doesn't have, at a cost that would be a large part of the running budget. Why not C: too much security code for a volunteer team before launch.

## Consequences

- `features/identity-accounts.md` specifies the sign-in screens, linking rules, guardian-created child logins and blacklist on top of Cognito.
- **Children without email:** a child is a **Person without an Account** (§3) — the identity and all history live in Judokisa's database, and Cognito holds nothing about the child. Guardians act for the child through their delegation. When the child later gets an email address, they get an Account linked to the *existing* Person, so their history follows. The preferred route is a guardian invite (the guardian enters the child's email, the child signs up from the link, and the account attaches to the Person with no matching or approval step); the fallback is the §4.16 claim (self sign-up at 13+, matched on name + date of birth + club, approved by a guardian, Club Representative or Administrator). A guardian's email cannot be reused for the child, because one verified email belongs to one account. Details in `features/identity-accounts.md`.
- Cognito Lambda triggers (pre-sign-up linking, blacklist check) are part of the backend codebase and its tests.
- Referee one-click links and JudoShiai credentials are issued and checked by Judokisa's backend, not Cognito.

## To verify before accepting

- Cognito Essentials in eu-north-1 with passkeys and email one-time codes through the API (not only managed login).
- Email delivery for Cognito codes through SES with our own domain, Finnish and English message texts.
- Pre-sign-up trigger linking for Google, Apple and Microsoft without duplicate users.
- Current price for Microsoft (OpenID Connect) federated users.

## Sources (checked 11.12.2026)

- [Cognito authentication flows](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-authentication-flow-methods.html) — passkeys and one-time passwords via choice-based sign-in, Essentials or Plus required
- [AWS sample: Cognito passwordless auth](https://github.com/aws-samples/amazon-cognito-passwordless-auth) and [magic links](https://github.com/aws-samples/amazon-cognito-passwordless-auth/blob/main/MAGIC-LINKS.md) — magic links not native
- [Cognito pricing](https://aws.amazon.com/cognito/pricing/) — 10,000 monthly active users free on Essentials; federated (OIDC/SAML) users billed after the first 50
- [Cognito managed login](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-managed-login.html); consent gap described by [Descope](https://www.descope.com/blog/post/mcp-auth-amazon-cognito)
- [Zitadel pricing](https://zitadel.com/pricing); Ory and Zitadel comparison ([CIAM Compass](https://guptadeepak.com/ciam-compass/compare/zitadel-vs-ory/)) — prices vary between sources
- [OpenAuth](https://github.com/anomalyco/openauth), [LiteLogin](https://github.com/litelogin/litelogin)
