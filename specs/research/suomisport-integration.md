# SuomiSport integration — research findings

| | |
|---|---|
| **Status** | Draft (research note, input for taking [§4.9](../requirements/4.09-suomisport.md) off hold and for the parked clubs slices) |
| **Requirements** | [§4.9](../requirements/4.09-suomisport.md), [§5 First Version Without SuomiSport Sync](../requirements/5-business-rules.md#first-version-without-suomisport-sync), [§5 SuomiSport-owned Fields](../requirements/5-business-rules.md#suomisport-owned-fields), [§6 SuomiSport](../requirements/6-integrations.md#suomisport-national-sports-service-platform); Q15, Q21, Q22, Q97, Q145, Q146, Q147, Q152 |
| **Sources** | SuomiSport API documentation v2, version 2.13.0 of 22.12.2026 (<https://doc.suomisport.fi/api/v2/>); SuomiSport's public OpenID Connect configuration; the current Judokisa's source (private repository, reviewed 25.12.2026) |
| **Last updated** | 25.12.2026 |

This note separates what the sources say from what we propose. **Nothing here is a decision.** No API call was made and no SuomiSport data was read, so statements about the API describe its documentation, and statements about the current system describe its code.

## 1. Summary

1. **SuomiSport can give a person's club, but only through their licence.** Each user licence names the organization it is tied to, usually a club. The documentation has no operation that lists a club's members.
2. **People without a licence are not in the licence data.** They need another way to have a club, whatever we choose for the rest.
3. **The current Judokisa already uses the API** with the federation's credentials, so access is possible in principle. The new Judokisa needs its own.
4. **Changes can be fetched incrementally,** and SuomiSport has a test environment.
5. **SuomiSport has a stable user ID.** The Sport-ID is not stable: it changes when an account is deleted.
6. **Sign-in with SuomiSport exists** and could link a Judokisa account to the right SuomiSport user without matching names.
7. **What a SuomiSport club means in Judokisa is the federation's and Markus's decision** (Q147). The API doesn't answer it.

## 2. How the current Judokisa uses SuomiSport

| Topic | What the code does |
|---|---|
| Schedule | A command meant for a nightly job fetches recent changes to licences and belts. The manual update was removed from the menu in October 2026, because double starts created duplicates |
| Licences | Stores name, birth **year**, gender, contacts, club name and licence period for each user licence |
| Guardians | Uses a guardian's email or phone when the person has none |
| Belts, referee levels, courses | Read as *granted merits*. The nightly command fetches only the belts |
| Matching competitors | By name and club, then name alone; no SuomiSport ID on the entry |
| Licence check | Compares the licence period with the competition date. "Analyze" lists missing licences, wrong birth years and wrong clubs for the organizer |
| Excel import | A Finnish competitor whose last name and birth year aren't in the licence data is rejected unless the import is forced |
| Club names | A hand-kept table of 140 clubs maps Judokisa names to SuomiSport names |
| Opting out | A referee can opt out of having their profile updated |

The current system has no club memberships or Club Representatives, so it can't show how those should work.

**For migration:** referee profiles created by the sync get the date of birth 1.1.2000 as a placeholder. These must not be migrated as real dates, because the age rules depend on the exact date.

## 3. What the API offers

| Need | Available | Limits |
|---|---|---|
| Access | OAuth 2.0 client credentials. Rights to the federation cover its clubs | Personal data is granted **field by field**, for example `USER_FIELD_BIRTH_DATE` or `USER_FIELD_GUARDIANS` |
| Licences | `GET /user-licence/{federation}`, also by licence period or by user | A lookup needs the user's internal ID. No search by name or Sport-ID was found |
| Club of a licence | ID, Sport-ID, name and official name of the organization | "Usually a club", so other organizations are possible |
| Club list | `GET /organization/{id}/list`: active organizations with ID and names | The list leaves out inactive clubs |
| Club transfer | An operation transfers a user licence to another club | Not stated: whether the old club stays visible, or whether the transfer changes the licence's modification time |
| Changes | `ts` returns what changed after a given time | Removed merits are returned for 31 days, and only with `includeDeleted` |
| Person | Names, exact date of birth, gender, nationality, contacts | Not stated: how the date of birth is verified |
| Guardians | Name and contacts | Returned only **if the person has no contact information of their own** |
| Belts, referee levels, course completions | Granted merits with granting and validity dates | One call per merit |
| Referee courses | Events with sign-ups, instructors and related merits | Past events only for 12 months. Not known: whether judo courses take sign-ups there |
| Deleted accounts | Deletion time on the user | The Sport-ID changes, the internal ID doesn't |
| Opting out | No such field was found | Judokisa must keep its own `gdpr_no_sync` |
| Sign-in | OpenID Connect with name, date of birth, verified email and the internal user ID (`s_user_id`) | No scope for clubs or dependants. Needs an agreement with SuomiSport |

## 4. What this means for the open questions

| Question | Learned | Still open |
|---|---|---|
| Q146 — Can we get clubs? | Yes for people with a licence, through an interface the current system already uses | Access for the new Judokisa, how many competitors have no licence, how fast a club change shows, and when it could be in use |
| Q15 — Which club data? | The club of each licence, for all licence periods. A person can have several licences | Whether a transfer overwrites the earlier club |
| Q147 — What does Judokisa decide? | Nothing: this is a policy question. Today a club mismatch is reported to the organizer | All three parts |
| Q21 — Sync design | See section 5 | The design, once Q146 and Q147 are answered |
| Q22 — Referee courses | Completions are recorded in SuomiSport as merits | Whether sign-ups also happen there |
| Q145 — Changing a date of birth | The exact date is available with the right grant | Who may change it, and for people not in SuomiSport |
| Q97 — Club list | The appendix matches the current system's table: 18 clubs have no SuomiSport name. *Pirkalan Judokerho Ry* and *Shinrai, Pirkkala* also share one | The federation confirms the shared names. The API's club list would help |
| Q152 — Sign-in with SuomiSport | It exists and gives the internal user ID | Whether we want it, and whether children and guardians can use it |

## 5. Proposal to evaluate

These proposals refine Q21. They need Markus's decision before anything is built.

1. **Club:** take the club from a valid licence. Keep a smaller "My clubs" for people without a licence and those who opted out.
2. **Club Representatives:** keep Judokisa's own approval. A licence says which club a person belongs to, not who may act for the club.
3. **Matching:** link a Person by SuomiSport's **internal user ID**, and show the Sport-ID only as information. Uncertain matches go to the merge review.
4. **Clubs by ID:** store the SuomiSport organization ID on each club, not only the name.
5. **Schedule:** a nightly sync of changes, a "sync now" for Administrators that can't run twice at once, and a regular full comparison.
6. **Licence check:** use the synced licences, and check a linked person live when they register. A missing licence stays a flag and never blocks an entry (§5 License Validation).
7. **Outages:** registration continues, and the licence is shown as not checked.
8. **Guardians:** a SuomiSport match can confirm a guardian, but the other ways stay, because guardians are often missing from the data.
9. **Personal data:** ask only for the fields we use. Never ask for the personal identity code.
10. **Opting out:** an opt-out covers all of the person's SuomiSport data, for competitors as well as referees.

## 6. Questions for the federation and SuomiSport

**Access**
1. Can the new Judokisa have its own credentials for the test and production environments? Who applies, who approves, and how long does it take?
2. Which personal data fields can we have, and what agreements do they need?
3. Are there call limits or costs?

**Data**

4. Does everyone who competes need a licence, including children and beginners?
5. After a club transfer, which club does the licence show, does the change appear in the incremental data, and is the old club kept?
6. How is the date of birth verified?
7. Are referee course sign-ups handled in SuomiSport?
8. Can SuomiSport tell who may act for a club?

**Rules**

9. Does the club on a licence count as confirmed, so that the club's representatives may act for the person (Q147)?
10. May a person compete for a club other than the one on their licence (Q147)?
11. How is the club set for people who aren't in SuomiSport or have opted out (Q147)?
12. Should people be able to sign in with SuomiSport, and can children and guardians use it (Q152)?

## 7. Next steps

1. Send the questions to the federation.
2. Get test credentials and check the points marked "not stated" above.
3. Decide Q146 and Q147, then take the parked slices up or drop them ([delivery plan](../delivery-plan.md#parked-slices--clubs-and-suomisport)).
