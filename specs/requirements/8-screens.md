# 8. Key Screens / Navigation Structure

```
Public
├── Competition list (upcoming)
├── Competition list (past)
├── Competitor search → Public competitor page (competition record)
├── Global materials library (categories, search)
└── Competition detail
    ├── Tab: Overview (name, dates, place, status, key facts, registration status, referee count)
    ├── Tab: Info (menu of info pages + files)
    ├── Tab: Competitor list (by category, with counts; followed highlighted)
    ├── Tab: Match list (upcoming matches per tatami; followed highlighted; live)
    ├── Tab: Registration (individual / kata / team forms)
    ├── Tab: Results (live and final; migrated for past competitions; hidden when there are none)
    └── Tab: Video streams (per tatami, fixed layouts)

Authenticated — Everyone
├── My profile (edit personal data)
├── My record (summary, competition history, match history, head-to-head) — also for my children
├── My people (children / athletes I act for; add child; link existing person; invite a child to their own login)
├── Who can act for me (guardians, coaches, helpers, club reps; approve / revoke / block)
├── My registrations (incl. waiting list positions)
├── Following (followed competitors and their upcoming competitions)
└── My data (download / request deletion)

Authenticated — Referee
├── Invitations (Yes / Maybe / No) and open calls
├── My availability
├── My career page (competitions, courses, license history; export)
└── Course list

Authenticated — Club Representative
├── Club members (add members, confirm memberships, register, previous competitors)
├── Bulk registration (in browser / Excel)
├── Pending guardian-link vouch requests
└── Club representatives (approve new)

Authenticated — Competition staff (Manager / Responsible / Video Operator) and Admin
├── Competition management
│   ├── Create competition; publish / cancel / complete
│   ├── Edit competition details, key facts & categories
│   ├── Staffing view & referees (suggestions, invite, open calls, responses, attendance)
│   ├── Competitor registrations (view, flag, license check, analyze, waiting list, close / reopen)
│   ├── Info pages & files (standard set, copy from previous year, notify registrants)
│   ├── Video streams & layout (Video Operator)
│   ├── Results upload status (JudoShiai connection, last update, errors)
│   └── SFTP users & SSH keys — legacy, on hold
├── Referee management (Coordinator / Commission / Admin)
│   ├── Referee directory (filters, export) & season statistics
│   ├── Career pages
│   ├── Referee license levels & expiry (manual in first version)
│   └── Course management (create, edit, participants, completions) — Course Instructor
├── Global materials library editing — Content Editor / Admin
├── User management (admin only)
│   ├── User list & search
│   ├── Create / edit / deactivate user; assign federation roles
│   ├── Duplicate person review & merge (incl. unmatched results)
├── Result reports (wrong / missing results)
│   └── GDPR management
├── Club management
├── Audit log
├── System status (Maintainer / Admin) — on hold
├── SuomiSport sync — on hold
└── Samurai Cup rankings — on hold
```
