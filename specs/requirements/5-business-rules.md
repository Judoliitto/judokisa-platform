# 5. Business Rules

## Competition Levels
| Code | Meaning |
|---|---|
| SM | Suomen mestaruus — Finnish Championships (main national championships) |
| NSM | *To be confirmed* — see [open questions](../open-questions.md) |
| SC | Samurai Cup — competition counted in the Samurai Cup points series (§4.10) |
| FJO | *To be confirmed* — see [open questions](../open-questions.md) |
| KV | International competition (creation roles in [§2.7](2-roles-and-permissions.md#27-permission-matrix)) |
| StarttiCup | Beginner-level competition series |
| Kata | Forms/kata competition |
| Team | Team event competition |
| Muu | Other / unclassified |

## Category Definition Rules
- Categories are defined per competition
- Each category specifies: short code (e.g. `M`, `N`, `P18`, `T15`), English name, Finnish name, minimum age, maximum age (0 = no limit), gender eligibility, and an ordered list of weight classes
- Age eligibility uses year of birth vs. competition year (not exact birthdate)
- Weight class notation: `-66` = under 66 kg (up to and including), `+100` = over 100 kg. An open-weight category has the single weight class `open` (Q85)
- A category or weight class that has entries cannot be deleted; other changes are allowed, and the entries' eligibility is re-checked (warn, don't block). Lowering a capacity moves nobody to the waiting list (Q80)
- Category gender eligibility: `men` / `women` / `both`. A person with gender *unspecified* is eligible only for `both` categories; men's and women's categories show an eligibility warning (warn, don't block)

## Referee Invitation States
```
Invited  → Maybe | Accepted | Declined     (referee may change between these until the competition starts)
Offered  → Accepted | Declined             (open-call offer, decided by the manager)
Accepted → Cancelled                       (referee withdraws; reason required; manager notified)
After the competition: Accepted → Attended | No-show
```
- *Maybe* replaces the former "Promising"; *Invited* replaces "Asked"; *Attended* replaces "Present"
- Responses can be recorded by the referee (link or signed in) or by the competition manager / an admin on their behalf; the audit log records who

## License Validation
- A competitor's license is valid if SuomiSport has an active (non-expired) license record for them. In the first version, the competition manager marks licenses as checked (see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync))
- License status is a flag — it does not block registration but is prominently visible to organizers
- Once the SuomiSport sync is in place, name or birth year mismatches between registration and SuomiSport data are also flagged separately

## StarttiCup Eligibility

> **⏸ On hold — not part of the first implementation.** Kept as reference from the current system; to be revisited. See [Scope](1-overview.md#scope-of-the-first-implementation).

- A competitor is flagged as ineligible for StarttiCup if they have **more than 5 wins** in regular-level competitions (i.e. 6 or more wins triggers the flag)
- Only wins from Finnish competitors are checked; foreign competitors (non-FIN) bypass the check entirely
- Wins in other beginner-type events (recognized by naming conventions) are excluded from the count to avoid double-penalizing beginners
- Win count is derived from the match history database
- The flag does not hard-block registration; it is surfaced as a warning visible to organizers during the analyze step

The query logic and beginner-event name patterns are specified when the StarttiCup check is taken off hold.

## Age Rules
- A person's date of birth is stored as an exact date. It is not verified against any trusted source in the first version; once the SuomiSport sync exists it comes from SuomiSport and is read-only
- Once set, a date of birth can be corrected by those allowed to edit identity fields (§2.6), except a change that moves the person across 13 or 18 on that day: only an Administrator may make it. Every change is audit-logged
- **Category eligibility** uses year of birth vs. competition year (unchanged; see Category Definition Rules)
- **Age 13 and 18 thresholds** (self sign-up, approving requests, guardian expiry) use the exact date of birth
- A person born on 29 February reaches an age on 28 February in non-leap years
- Under 13: cannot sign up on their own; a guardian can create a login for them
- 13–17: can sign up on their own; guardians keep their rights until 18
- 18: guardian delegations end automatically (see [§4.16](4.16-identity-and-delegation.md))
- Public competitor page of a 13–17-year-old: the athlete and their guardians can each hide and show it, and the latest change applies; under 13 only a guardian decides (§4.17)

## Delegation Rules
- A delegation is only effective while its status is Active and, for Guardian type, before the subject's 18th birthday
- Pending or rejected requests give no access to the subject's data
- A guardian cannot revoke another guardian; only an Administrator can
- A block on a club's representatives overrides the club-based default for that athlete
- Club Representative authority applies only to persons who are members of that club (per confirmed club membership — see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync))

## First Version Without SuomiSport Sync
The SuomiSport sync is on hold (see [Scope](1-overview.md#scope-of-the-first-implementation)). Until it is in place, the first version uses these stand-ins. The SuomiSport ID is still stored on each Person, so the sync can later replace manually entered data.

| Normally from SuomiSport | First-version approach |
|---|---|
| Club membership (decides whom a Club Representative can register) | Recorded in Judokisa, confirmed by both sides: when a Club Representative adds a member, the athlete (13+) or a guardian confirms it; when an athlete or guardian selects the club, a Club Representative of that club confirms it. If nobody can answer for the athlete in Judokisa (no account or under 13, and no guardian), the club's addition is confirmed at once. Until confirmed, the membership shows as the person's club but gives the club's representatives no rights; requests in a club without a representative go to an Administrator after 14 days (Q75, Q76) |
| Competitor license check | The competition manager marks each competitor's license as checked (who and when are recorded); unchecked licenses are flagged to organizers |
| Referee license levels and expiry dates | Entered and maintained by Administrators or Commission members; initial values come from the migrated data |
| Automatic guardian verification from SuomiSport guardian contacts | Not available; the other verification methods apply (athlete approval, Club Representative vouching, existing guardian invite, Administrator) |
| Read-only SuomiSport-owned fields | All fields are Judokisa-owned and editable by those allowed in §2.6; the read-only marking applies once the sync is in place |
| Course completions | Recorded in Judokisa by an Administrator |

## SuomiSport-owned Fields

> Applies once the SuomiSport sync is in place. Until then, see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync).

- Fields synced from SuomiSport (e.g. name, date of birth, club membership, grade, licenses, referee license level) are read-only in Judokisa
- The UI marks these fields clearly (e.g. an icon and the text "From SuomiSport — change it in SuomiSport") and links to SuomiSport where possible
- **Phone and email are always Judokisa-owned and editable**, even when SuomiSport also holds contact details (SuomiSport values may pre-fill them when a Person is first created, but never overwrite later edits)
- Other Judokisa-only fields (e.g. postal address, default category and weight) are editable by those allowed in §2.6
- For persons with the GDPR no-sync flag, or not present in SuomiSport, all fields are Judokisa-owned

## SFTP Access Security

> **⚠️ Out of scope for the first implementation — legacy implementation, to be revisited.** The content below describes how the current system works and is kept for reference. It must be redesigned before it is built; see [Scope](1-overview.md#scope-of-the-first-implementation).

- SFTP users have no shell access; they are confined to their competition directory only
- Only SSH key authentication is allowed — password authentication is disabled
- Private keys are generated once per competition and downloadable only by admins

## Geographic Areas
Finland is divided into 6 areas, used for competitions, referee recruitment and reporting:
Southwest, West, North, East, Southeast, South.
