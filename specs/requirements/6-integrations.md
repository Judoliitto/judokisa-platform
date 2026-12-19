# 6. External Integrations

## SuomiSport (national sports service platform)

> **⏸ On hold — not part of the first implementation.** Kept as reference from the current system; to be revisited. See [Scope](1-overview.md#scope-of-the-first-implementation) and open questions Q21–Q22.

- **What:** OAuth2-authenticated REST API
- **Why:** Authoritative source for referee licenses, competitor certifications, and club master data
- **Data consumed:** Referee personal data, license periods, judo grade, training course completions, club info, guardian contacts for minors
- **Direction:** SuomiSport → Judokisa (read-only sync)
- **Trigger:** Background job, manually triggered by admin or scheduled

## JudoShiai (Competition Management Software)
- **What:** Desktop software used by referees during competitions to manage brackets and record match results
- **Why:** Live and final results come from JudoShiai — they are not entered manually into Judokisa
- **Export to JudoShiai:** Judokisa exports the competitor list as a CSV file that JudoShiai imports, with the entry ID in JudoShiai's ID column (Q20, Q62)
- **Integration:** JudoShiai data reaches Judokisa in real time through the HTTPS results interface (§4.7). JudoShiai itself only uploads by FTP/SFTP, so a Judokisa uploader at the venue or an HTTPS upload added to JudoShiai sends the data (Q36, Q61). *Legacy:* the current system uses SFTP uploads of JSON files (§4.8, kept for reference)
- **Data received:** competitor list as drawn, match order per tatami, match results (incl. winning score), final standings

## Email (Outbound)
- **Why:** Sign-in codes and magic links, email verification, registration confirmations, waiting list notifications, competition cancellations, info page change notifications, referee invitations, reminders and messages, calendar invitations (.ics), delegation requests and approvals, guardian invitations for a child to claim their account, 18th-birthday notifications
- **Delivery:** a transactional email service (deliverability requirements in §7)

## Web Push
- **Why:** Optional notifications for referees (and other users) who install the site on their phone
- **Direction:** Judokisa → user's browser

## Video Platforms
- **Why:** Live streams per tatami are embedded from YouTube or Vimeo (§4.7); Judokisa does not host video

## Maps and Embeds
- **Why:** Venue maps and allow-listed embeds in info pages (§3 Info Pages & Files), e.g. Google Maps

## Social Authentication
- **Why:** Lower barrier to account creation for referees, guardians, coaches and athletes
- **Providers:** Google, Apple, Microsoft (alongside email one-time code and passkeys; see [§4.14](4.14-accounts-and-sign-in.md))
