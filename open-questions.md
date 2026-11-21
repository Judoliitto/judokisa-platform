# Judokisa — Open Questions for Domain Experts

Items that need confirmation from Judoliitto / domain experts before the requirements are final. When a question is answered, record the answer and update `requirements.md`.

| # | Topic | Question | Where in requirements | Status | Answer |
|---|---|---|---|---|---|
| Q1 | Competition levels | What does **NSM** stand for (e.g. *Nuorten SM* = youth championships)? | §3 Competition, §5 Competition Levels | Open | |
| Q2 | Competition levels | What does **FJO** stand for and which events use it? | §3 Competition, §5 Competition Levels | Open | |
| Q3 | Samurai Cup | Is a competition counted in Samurai Cup only when its level is **SC**, or can e.g. an SM event also count? | §4.10, §5 | On hold (Samurai Cup on hold) | |
| Q4 | Categories | **N21** (U21 women) has min age 15 while **M21** (U21 men) has 18. Is this intentional or a data error? | §3 Competition Categories | Open | |
| Q5 | Referee invitations | Which status changes are allowed beyond those listed? E.g. can *Promising* become *Agreed* or *Declined*, can *Agreed* become *Declined* (cancellation), and how is a no-show recorded? | §5 Referee Invitation States | Answered | New flow: Invited → Maybe / Accepted / Declined (changeable until the competition); Accepted → Cancelled with reason; afterwards Attended / No-show. Open-call offers: Offered → Accepted / Declined. See §5. |
| Q6 | Roles | Who can create non-KV competitions — Coordinators ("manage calendar entries"), or Administrators only? | §2.5 | Open | |
| Q7 | Roles | Who can assign competition staff (managers, operators) — Commission and Admin only, or also Coordinators? | §2.5 | Open | |
| Q8 | Samurai Cup | Who can generate Samurai Cup standings, and should the standings be public? | §2.5, §4.10 | On hold (Samurai Cup on hold) | |
| Q9 | Audit log | How long must audit log entries be retained? | §2.6 | Open | |
| Q10 | Roles | Should Course Instructors manage all courses, or only the courses they are listed as instructors for? | §2.2 | Open | |
| Q11 | Privacy / legal | What is the legal basis for processing competitor and minor data (membership, legitimate interest, consent)? Guardian links are designed as *authorisation*, not GDPR consent — confirm with the federation's DPO or legal counsel. | §2.6, §4.14, §4.16 | Open | |
| Q12 | Privacy | How long are competitor contact details (phone, email) kept after a competition? Proposed: 12 months. | §4.14 | Answered | 3 months after the competition ends. |
| Q13 | Privacy | When a person requests deletion, do their past results keep their name (sporting history) or are they anonymised? | §4.14 | Open | |
| Q14 | Privacy | Should guardians be able to have a minor shown publicly as first name + initial only? Does this conflict with federation result-publishing rules? | §4.14, §3 Person | Answered | Yes — minors are shown publicly with full name, club and category, as today. No initials option. |
| Q15 | Identity | Which club membership data does SuomiSport provide (current only, history, multiple clubs)? This defines which persons a Club Representative can register. | §2.4, §4.9 | Open | |
| Q16 | Identity | Are phone and email synced from SuomiSport (and therefore read-only), or kept separately in Judokisa so guardians can edit them? | §3 Person, §5 SuomiSport-owned fields | Answered | Phone and email are Judokisa-owned and editable; SuomiSport may only pre-fill them on creation. |
| Q17 | Referees | Are there minimum referee license level requirements per competition level (e.g. SM needs N referees at A level or above)? | §4.2, §3 Competition | Open | |
| Q18 | Operations | Who operates the system after launch (volunteer, contractor, federation staff) and receives monitoring alerts? | §7 Monitoring & Operations | Open | |
| Q19 | Accessibility | Does Finnish accessibility legislation (Act on the Provision of Digital Services) formally apply to Judoliitto's service? | §7 Accessibility | Open | |
| Q20 | JudoShiai | Which competitor list import formats does JudoShiai support? Should Judokisa provide a direct JudoShiai-compatible export (in addition to Excel) in the first version? | §4.4, §6 JudoShiai | Open | |
