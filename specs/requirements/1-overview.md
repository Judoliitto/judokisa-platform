# 1. System Overview

**Judokisa** is a web application used by the Finnish Judo Federation (Judoliitto) to manage the full lifecycle of judo competitions in Finland — from creating a competition and recruiting referees, to registering competitors and publishing results and video streams. It also tracks referee careers, licenses, and training.

**Core problem it solves:** Before this system, competition organizers had no unified platform to coordinate referees, accept competitor registrations, validate licenses, and publish results. The Federation needed a single source of truth for all competitions, which can later be connected to the national sports platform (SuomiSport).

**Languages:** the whole UI is available in Finnish (default) and English — see [§4.15](4.15-language-support.md).

## Scope of the first implementation

**Results from JudoShiai — in scope, interface to be specified:** JudoShiai data reaches Judokisa in real time through an **HTTPS results interface** (see [§4.7](4.07-results-and-video.md)). JudoShiai itself can only upload by FTP/SFTP (Q36), so the data is sent either by a small Judokisa uploader at the venue or by an HTTPS upload added to JudoShiai; which one is decided later (Q61). The protocol details, authentication and data format are defined in the specification.

**Out of scope (parked — legacy implementation, kept for reference):** the current system's SFTP-based upload mechanism. It may inform the interface design but is not built as such.
- [§4.8 SFTP User Management](4.08-sftp-users.md) — entirely
- [§4.11 Competition Results for Press](4.11-press-results.md) — entirely
- [§5 SFTP Access Security](5-business-rules.md#sftp-access-security)

Ideas to evaluate when specifying the results interface: per-competition tokens instead of SFTP and SSH keys, a Live → Provisional → Final results lifecycle, and versioned storage of uploaded data.

**Not included:**
- Referee travel expenses, daily allowances and other compensation
- Payments — entry fees are paid outside the system; each competition publishes payment instructions in its key facts and info pages (§4.12)

**On hold (to be revisited):**
- Training course improvements (Q23) — current course management (course data, instructors, participant lists) stays as described in §3
- [§4.9 SuomiSport Integration](4.09-suomisport.md) and the [§6 SuomiSport](6-integrations.md#suomisport-national-sports-service-platform) integration — the sync design is to be revisited (Q21). Features that depend on SuomiSport data use the stand-ins in [§5 First Version Without SuomiSport Sync](5-business-rules.md#first-version-without-suomisport-sync)
- [§4.10 Samurai Cup Rankings](4.10-samurai-cup.md)
- [§5 StarttiCup Eligibility](5-business-rules.md#startticup-eligibility) and the StarttiCup restriction in §4.3
- [§4.20 System Status Page](4.20-status-page.md) for Maintainers — in the first implementation, maintainers use the cloud provider's own monitoring tools and the alerts in §7 Monitoring & Operations

**In scope:** video streaming and live results (§4.7), the upcoming match list (§4.18), match history and competitor records (§4.17), and the open API for clubs and personal apps (§4.19) — public read access only in the first implementation; user-delegated and app-to-app access come later. Results come from the real-time results interface for new competitions and from migrated data for past ones.

The permission matrix row for managing SFTP users and keys (§2.7) refers to the legacy mechanism and is on hold.
