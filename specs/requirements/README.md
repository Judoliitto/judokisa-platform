# Judokisa — Product Requirements

> **Purpose:** These documents capture the *what* and *why* of the Judokisa system — complete enough for Claude to design and build a new implementation from scratch. Implementation details from the original codebase have been intentionally omitted.
>
> **Related documents:** [specs index](../README.md) (detailed specifications, one file per area) · [appendix-clubs.md](../appendix-clubs.md) (club list) · [open-questions.md](../open-questions.md) (items to confirm with domain experts)

The requirements are split into one file per chapter, and one file per feature section in §4, so that a task loads only the sections it needs. Section numbers (`§4.3`) are stable and are how specs cite the requirements.

## Sections

| § | Section | Why |
|---|---|---|
| §1 | [System Overview](1-overview.md) |  |
| §2 | [User Roles & Permissions](2-roles-and-permissions.md) |  |
| §3 | [Core Entities](3-core-entities.md) |  |
| §4 | <a id="4-feature-requirements"></a>**Feature requirements** (one file per section below) | |
| §4.1 | [Competition Lifecycle Management](4.01-competition-lifecycle.md) | The Federation needs to publish upcoming competitions and manage them from creation to post-event archival. |
| §4.2 | [Referee Recruitment & Management](4.02-referee-recruitment.md) | For each competition, the right number of qualified referees must be recruited, confirmed, and tracked — fairly across the referee pool, and with as little manual chasing as possible. |
| §4.3 | [Competitor Registration](4.03-competitor-registration.md) | Competitors must be registered for specific weight categories with validated licenses and age eligibility. |
| §4.4 | [Bulk Registration](4.04-bulk-registration.md) | Club coaches need to register many competitors at once efficiently. |
| §4.5 | [Kata Registration](4.05-kata-registration.md) | Kata (forms) competitions use pairs of athletes, not individuals. |
| §4.6 | [Team Event Registration](4.06-team-registration.md) | Some competitions include team events requiring grouped entries. |
| §4.7 | [Results & Video Streaming](4.07-results-and-video.md) | Spectators and remote followers want to follow competition results and watch matches in real time. |
| §4.8 | [SFTP User Management](4.08-sftp-users.md) | JudoShiai operators need secure file-upload access to exactly one competition's directory — no more. |
| §4.9 | [SuomiSport Integration](4.09-suomisport.md) | SuomiSport is the national sports service platform used by Finnish sports federations, including Judoliitto, for licenses, memberships and training records. |
| §4.10 | [Samurai Cup Rankings](4.10-samurai-cup.md) | The Federation runs a multi-event points series (Samurai Cup) to rank competitors across the season. |
| §4.11 | [Competition Results for Press](4.11-press-results.md) | Journalists and press contacts need a clean, copy-paste-ready result list in a standardized format that can be dropped directly into a press release or news article without further editing. |
| §4.12 | [Competition Info Pages & Files](4.12-info-pages.md) | Each competition has specific information (schedules, rules, accommodation, maps, entry fees) that must be published to participants and the public — in a form that works on phones, can be linked to and found, and doesn't have to be rebuilt every year. |
| §4.13 | [Global Materials Library](4.13-materials-library.md) | The Federation publishes general judo resources (rulebooks, forms, guidelines) not tied to any specific competition. |
| §4.14 | [Accounts & Sign-in](4.14-accounts-and-sign-in.md) | Referees, staff, guardians, coaches and athletes need a low-friction, secure way to sign in. |
| §4.15 | [Language Support](4.15-language-support.md) | International competitions require English; Finnish is the daily working language. |
| §4.16 | [Identity, Guardianship & Delegation](4.16-identity-and-delegation.md) | Most competitors are minors. |
| §4.17 | [Competitor Record & History](4.17-competitor-record.md) | Athletes (and their parents) want to see their judo career in one place — competitions entered, podium places, wins and losses, and how they have fared against specific opponents. |
| §4.18 | [Following Competitors](4.18-following.md) | Parents, coaches, friends and fans want to keep track of specific athletes — especially during a competition, when many matches run on several tatami at once. |
| §4.19 | [Open API for Clubs and Personal Apps](4.19-open-api.md) | Clubs and individuals want to use Judokisa data and functions in their own websites and apps (e.g. |
| §4.20 | [System Status Page](4.20-status-page.md) | Volunteer maintainers need a quick, real-time view of whether the system is working, especially on competition days, without access to the cloud console or to personal data. |
| §5 | [Business Rules](5-business-rules.md) |  |
| §6 | [External Integrations](6-integrations.md) |  |
| §7 | [Non-Functional Requirements](7-non-functional.md) | The volunteer team needs basic usage data to decide what to improve — not to profile users. |
| §8 | [Key Screens / Navigation Structure](8-screens.md) |  |
| §9 | [Data Volumes & Scale Indicators](9-data-volumes.md) |  |
