# Judokisa — Sample Data for Prototypes

> **Purpose:** Realistic content for UX prototypes (Claude Design). **Clubs are real** (from [appendix-clubs.md](appendix-clubs.md)); **all people, competitions, addresses, results and payment details are made up**, except the video stream address in section 5. Any resemblance to real persons is coincidental. Do not use in production.
>
> **"Today"** in the prototypes is **Sunday 22.11.2026**. Category ages use birth year vs. competition year (§5 Category Definition Rules).
>
> **On staging** the real date decides. When the sample data is loaded there, each published competition that has ended by then is loaded as completed (`BR-CMP-022`). So Lahden Marraskuun Judo 2026 and Tampereen Talvijudo 2026 are completed there once their dates have passed. The seed files and the local stack keep the state of 22.11.2026; on the real date, `pnpm job complete-competitions` completes the ones that ended at least 7 days ago.

---

## 1. Personas as data

| Persona | Person | Born | Club | Notes |
|---|---|---|---|---|
| Sanna, parent | **Sanna Lehtinen** | 14.6.1985 | — (not a competitor) | Guardian of Eetu and Iida; signs in with Google; Video Operator of *Lahden Marraskuun Judo 2026* |
| Sanna's child | **Eetu Lehtinen** | 14.3.2017 | Vantaan Jukara | 6th kyu (white belt), usually -30 kg; no own login |
| Sanna's child | **Iida Lehtinen** | 2.8.2012 | Vantaan Jukara | 3rd kyu (green belt), usually -44 kg; has own login (14) |
| Child not yet linked to Sanna | **Oona Lehtinen** | 9.5.2019 | Vantaan Jukara | 6th kyu (white belt); no own login; found by a link request in the add-child reference screens (#433) |
| Made-up child for the add-child create form | **Elsa Lehtinen** | 9.5.2019 | Vantaan Jukara | 6th kyu (white belt); typed into the "Add child" form (`F4-family-add-child-created`, #493, and the browser tests); no record, no seed row, no own login |
| Mikko, coach | **Mikko Rantanen** | 3.11.1979 | Tampereen Judo | Club Representative for Tampereen Judo; 2nd dan; JudoShiai Operator of *Lahden Marraskuun Judo 2026* |
| Aino, teen athlete | **Aino Koskinen** | 21.5.2011 | Seinäjoen JS | 1st kyu (brown belt), -57 kg; own login; guardian: Tiina Koskinen |
| Jari, referee | **Jari Mäkelä** | 9.9.1972 | Turun Judoseura | Referee license **B**, area **Southwest**, 7 competitions this season |
| Leena, manager | **Leena Virtanen** | 27.1.1981 | Espoon JK | Competition Manager and primary contact of *Espoon Kevätjudo 2027* (draft), *Lahden Marraskuun Judo 2026* (published), *Savon Judo 2026* (completed) and *Rovaniemen Joulujudo 2026* (cancelled) |
| Coordinator | **Petri Honkanen** | 12.4.1968 | Helsingin Judosport | Coordinator (federation role) |
| Administrator | **Kaisa Nieminen** | 8.8.1976 | — | Administrator (federation role); added for development sign-in |
| Commission member | **Antti Salo** | 30.1.1970 | Oulun JK | Competition Commission member; can create competitions at any level; Competition Manager and primary contact of *Aurajoen Judo Open 2027 (testi: jonosta käsin)*; added for development sign-in |
| Competition Responsible | **Heidi Laine** | 5.5.1988 | Espoon JK | Competition Responsible of *Espoon Kevätjudo 2027* and *Lahden Marraskuun Judo 2026* |
| Maintainer | **Ville Mattila** | 19.10.1990 | — | Maintainer only: no access to personal data |

Email addresses, where a flow needs one, are `firstname.lastname@example.com` without Finnish letters (e.g. `jari.makela@example.com`). `example.com` is reserved and never delivers mail.

**Gender** (registration needs it). Women: Sanna, Iida, Aino, Leena, Kaisa, Heidi and Tiina; Venla, Emma, Sofia, Ella and Saga (section 3); Katja, Nina and Marjut; Noora, Anni and Sini (section 8); Milla, Pinja and Ronja (section 6). Men: everyone else.

The seed saves a **default weight class** for Eetu (-30), Iida (-44), Aino (-57) and Mikko's club members (section 3). Sanna's phone number is the one in section 4; no one else has one.

### 1.1 Development sign-in personas

While sign-in is mocked (developer-experience.md §5.4), the sign-in screen offers these people as shortcuts, as in the design prototype. Choosing one only says *who* signs in. Their roles, staff places, club memberships and delegations come from this seed data, and the authorization layer checks them on every request.

| Shortcut | What they can do (from the seed) |
|---|---|
| Sanna Lehtinen | Guardian of Eetu (no login) and Iida (own login); Video Operator of *Lahden Marraskuun Judo 2026* |
| Iida Lehtinen | 14-year-old with her own login; guardian Sanna |
| Aino Koskinen | 15-year-old with her own login; Tiina Koskinen's guardian request is pending |
| Mikko Rantanen | Club Representative of Tampereen Judo; JudoShiai Operator of *Lahden Marraskuun Judo 2026* |
| Leena Virtanen | Competition Manager of Espoon Kevätjudo 2027, Lahden Marraskuun Judo 2026, Savon Judo 2026 and Rovaniemen Joulujudo 2026 |
| Antti Salo | Competition Commission member; Competition Manager of Aurajoen Judo Open 2027 (testi: jonosta käsin) |
| Kaisa Nieminen | Administrator |

Others in the seed have accounts but no shortcut. Enter their address on the sign-in page, under "Sign in with another email":

| Person | Address | What they can do (from the seed) |
|---|---|---|
| Jari Mäkelä | `jari.makela@example.com` | Referee, licence B |
| Heidi Laine | `heidi.laine@example.com` | Competition Responsible of Espoon Kevätjudo 2027 and Lahden Marraskuun Judo 2026 |
| Petri Honkanen | `petri.honkanen@example.com` | Coordinator |
| Ville Mattila | `ville.mattila@example.com` | Maintainer |
| Sami Vuorinen | `sami.vuorinen@example.com` | Referee migrated without a date of birth |
| Joel Karppinen | `joel.karppinen@example.com` | The second Administrator in the seed |

### 1.2 Competition staff (seed)

Every staff assignment in the seed (`packages/db/seed/0010-competition-staff.json`). No other competition has staff in the seed. Tampereen Talvijudo 2026 is published with no staff.

| Competition | Status | Person | Role | Primary contact |
|---|---|---|---|---|
| Espoon Kevätjudo 2027 | Draft | Leena Virtanen | Competition Manager | yes |
| Espoon Kevätjudo 2027 | Draft | Heidi Laine | Competition Responsible | no |
| Lahden Marraskuun Judo 2026 | Published | Leena Virtanen | Competition Manager | yes |
| Lahden Marraskuun Judo 2026 | Published | Heidi Laine | Competition Responsible | no |
| Lahden Marraskuun Judo 2026 | Published | Sanna Lehtinen | Video Operator | no |
| Lahden Marraskuun Judo 2026 | Published | Mikko Rantanen | JudoShiai Operator | no |
| Savon Judo 2026 | Completed | Leena Virtanen | Competition Manager | yes |
| Rovaniemen Joulujudo 2026 | Cancelled | Leena Virtanen | Competition Manager | yes |
| Aurajoen Judo Open 2027 (testi: jonosta käsin) | Published | Antti Salo | Competition Manager | yes |

---

## 2. Competitions

| Competition | Date | Venue | Level | Status | Registration | Entrants | Use in flows |
|---|---|---|---|---|---|---|---|
| **Lahden Marraskuun Judo 2026** | Sun 22.11.2026 | Lahti, Kisapuiston urheiluhalli (made up) | Muu | Published — **live today** | Closed | 164 | F2 live: match list, results, video, following |
| **Tampereen Talvijudo 2026** | Sat 12.12.2026 | Tampere, Hervannan liikuntahalli (made up) | SC | Published | **Open** until 1.12.2026 23:59 | 231 / 250 | F4 parent, F5 coach bulk registration |
| **Rovaniemen Joulujudo 2026** | Sat 19.12.2026 | Rovaniemi | Muu | **Cancelled** (venue unavailable) | — | 58 (notified) | Cancelled banner state |
| **Pohjoisen Judokisat 2027** | Sat 30.1.2027 | Oulu | Muu | Published | Open until 15.1.2027 — **full** | 180 / 180 + **6 on waiting list** | Waiting list states |
| **Espoon Kevätjudo 2027** | Sat 13.3.2027 | Espoo, Tapiolan judosali (made up) | Muu | **Draft** → being set up | Opens 1.1.2027, closes 1.3.2027 | 0 / 300 | F8 manager setup, staffing |
| **Judon SM-kilpailut 2027** | Sat–Sun 17.–18.4.2027 | Seinäjoki | SM | Published | Opens 1.2.2027 (**not yet open**) | 0 | "Not yet open" state |
| **Vantaan Kesäjudo 2027** | Sat 5.6.2027 | Vantaa, Korson judosali (made up) | Muu | Published | **Open** 1.11.2026 00:00 – 23.5.2027 23:59 | 30 / 200 | Open and not full on any date of the demos; F4/F5 registration |
| **Savon Judo 2026** | Sat 17.10.2026 | Kuopio | SC | **Completed** | — | 142 | Past competition, results, records |
| **Aurajoen Judo Open 2027 (testi: jonosta käsin)** | Sat 6.11.2027 | Turku, Aurajoen liikuntahalli (made up) | KV | Published | **Open** 1.11.2026 00:00 – 24.10.2027 23:59; promotion **by hand** | 11 / 12 + **2 on waiting list** | International: country column, foreign competitors, promoting by hand. The name says so, to keep it apart from the normal queue |
| **Porvoon Jokijudo 2027** | Sat 20.11.2027 | Porvoo, Porvoon jokihalli (made up) | Muu | Published | **Open** 1.11.2026 00:00 – 7.11.2027 23:59; promotion **automatic** | 11 / 12, nobody waiting | Trying the waiting list: the next entry fills it, the one after is 1st in the queue, and a withdrawal promotes them |

### 2.1 Key facts example — Espoon Kevätjudo 2027

| Field | Value |
|---|---|
| Weigh-in | Fri 12.3.2027 18:00–20:00 and Sat 13.3.2027 7:30–8:30 |
| Competition starts | Sat 13.3.2027 at 10:00 |
| Entry fee | 35 € per competitor · 40 € per kata pair |
| Payment instructions | Bank transfer to Espoon JK, account FI00 0000 0000 0000 00 *(example)*, reference: competitor's name. Pay by 1.3.2027 |
| Invitation | `Espoon-Kevatjudo-2027-kutsu.pdf` |
| Tatami | 4 · match duration 4 min (U15 and younger 3 min) |
| Referees needed | 12 (at least 2 with A license) |
| Previous edition | Espoon Kevätjudo 2026 (copy info pages from it) |

**Standard info pages (Draft):** Yleistä / General info · Aikataulu / Schedule · Punnitus / Weigh-in · Osallistumismaksu / Entry fee & payment · Matkat ja majoitus / Travel & accommodation · Yhteystiedot / Contacts — English versions missing for "Travel & accommodation" and "Contacts".

### 2.2 Overview details of the public competitions

Shown on the F1 overview screens of the prototype (`design/reference/F1-overview-*.png`). Account numbers are examples. Times are Finnish time.

| Competition | Area | Tatami | Weigh-in | Entry fee | Payment instructions | Other |
|---|---|---|---|---|---|---|
| Tampereen Talvijudo 2026 | Länsi-Suomi (west) | 4 | pe 11.12.2026 klo 18.00–20.00 ja la 12.12.2026 klo 7.30–8.30 / Fri 11.12.2026 18:00–20:00 and Sat 12.12.2026 7:30–8:30 | 35 € kilpailijalta / 35 € per competitor | Tilisiirto: Tampereen Judo, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 1.12.2026. / Bank transfer to Tampereen Judo, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 1.12.2026. | Changes and withdrawals until 5.12.2026 23:59 |
| Pohjoisen Judokisat 2027 | Pohjois-Suomi (north) | 3 | pe 29.1.2027 klo 18.00–20.00 / Fri 29.1.2027 18:00–20:00 | 35 € kilpailijalta / 35 € per competitor | Tilisiirto: Oulun JK, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 15.1.2027. / Bank transfer to Oulun JK, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 15.1.2027. | |
| Judon SM-kilpailut 2027 | Länsi-Suomi (west) | 4 | pe 16.4.2027 klo 18.00–20.00 / Fri 16.4.2027 18:00–20:00 | 45 € kilpailijalta / 45 € per competitor | Tilisiirto: Seinäjoen JS, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 1.4.2027. / Bank transfer to Seinäjoen JS, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 1.4.2027. | |
| Vantaan Kesäjudo 2027 | Etelä-Suomi (south) | 3 | la 5.6.2027 klo 7.30–8.30 / Sat 5.6.2027 7:30–8:30 | 30 € kilpailijalta / 30 € per competitor | Tilisiirto: Vantaan Jukara, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 23.5.2027. / Bank transfer to Vantaan Jukara, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 23.5.2027. | |
| Savon Judo 2026 | Itä-Suomi (east) | 3 | la 17.10.2026 klo 7.30–8.30 / Sat 17.10.2026 7:30–8:30 | 30 € kilpailijalta / 30 € per competitor | Tilisiirto: JS Sakura, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 10.10.2026. / Bank transfer to JS Sakura, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 10.10.2026. | |
| Rovaniemen Joulujudo 2026 | Pohjois-Suomi (north) | 3 | — | — | — | Cancellation reason: Kilpailupaikka ei ole käytettävissä. / The venue is not available. |
| Aurajoen Judo Open 2027 (testi: jonosta käsin) | Lounais-Suomi (southwest) | 2 | la 6.11.2027 klo 7.30–8.30 / Sat 6.11.2027 7:30–8:30 | 40 € kilpailijalta / 40 € per competitor | Tilisiirto: Turun Judoseura, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 24.10.2027. / Bank transfer to Turun Judoseura, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 24.10.2027. | Waiting list promoted by hand |
| Porvoon Jokijudo 2027 | Etelä-Suomi (south) | 2 | la 20.11.2027 klo 7.30–8.30 / Sat 20.11.2027 7:30–8:30 | 30 € kilpailijalta / 30 € per competitor | Tilisiirto: Shirokawa, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 7.11.2027. / Bank transfer to Shirokawa, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 7.11.2027. | Waiting list promoted automatically |

### 2.3 Categories and entries per category

Every competition in the table of section 2 has the twelve default individual categories of requirements §3, with the default weight classes and no capacity per category. The numbers of registered entries per category are made up; they add up to the competition's entrants.

| Code | Name (FI) | Name (EN) | Lahden Marraskuun Judo 2026 | Tampereen Talvijudo 2026 | Rovaniemen Joulujudo 2026 | Pohjoisen Judokisat 2027 | Savon Judo 2026 | Vantaan Kesäjudo 2027 | Aurajoen Judo Open 2027 (testi: jonosta käsin) | Porvoon Jokijudo 2027 |
|---|---|---|---|---|---|---|---|---|---|---|
| M | Miehet | Men | 12 | 22 | 5 | 14 | 10 | 5 | 4 | 4 |
| M21 | U21 miehet | U21 men | 10 | 18 | 3 | 12 | 9 | 2 | 2 | 2 |
| P18 | U18 pojat | U18 boys | 18 | 26 | 6 | 20 | 15 | 3 | 1 | 1 |
| P15 | U15 pojat | U15 boys | 22 | 34 | 9 | 28 | 21 | 4 | 0 | 0 |
| P13 | U13 pojat | U13 boys | 24 | 32 | 10 | 26 | 20 | 3 | 0 | 0 |
| P11 | U11 pojat | U11 boys | 26 | 30 | 9 | 24 | 18 | 4 | 0 | 0 |
| N | Naiset | Women | 6 | 9 | 2 | 8 | 6 | 3 | 3 | 3 |
| N21 | U21 naiset | U21 women | 5 | 8 | 1 | 6 | 5 | 1 | 1 | 1 |
| T18 | U18 tytöt | U18 girls | 9 | 12 | 3 | 10 | 8 | 1 | 0 | 0 |
| T15 | U15 tytöt | U15 girls | 14 | 18 | 4 | 14 | 12 | 2 | 0 | 0 |
| T13 | U13 tytöt | U13 girls | 10 | 12 | 3 | 10 | 10 | 1 | 0 | 0 |
| T11 | U11 tytöt | U11 girls | 8 | 10 | 3 | 8 | 8 | 1 | 0 | 0 |

Espoon Kevätjudo 2027 and Judon SM-kilpailut 2027 have no entries yet. Every counted competitor has an entry in the seed: the named ones of sections 2.5, 2.6 and 8 and the generated ones of section 2.7.

### 2.4 Competitions used by integration tests

Two competitions are inserted by `apps/api/test/integration/competition-overview.test.ts` after the seed is loaded. They are **not** in the seed and not in the table of section 2. The test uses these values.

| Field | Peruttu luonnos 2027 | Savon Judo 2027 |
|---|---|---|
| Slug | `peruttu-luonnos-2027` | `savon-judo-2027` |
| Status | Cancelled, before it was ever published | Published |
| Level | Muu | SC |
| Date | Sat 6.2.2027 | Sat 16.10.2027 |
| City | Espoo | Kuopio |
| Previous edition | — | Savon Judo 2026 |
| Purpose | A cancelled draft. Its slug and ID must give 404 (AC-CMP-001). | The next edition of Savon Judo 2026. The overview links to Savon Judo 2026 as its previous edition (BR-CMP-004). |

The test also adds two categories to Savon Judo 2027 (`OPEN`, with one weight class `open`, `max_entries` 40 and `registered_count` 12, and `KATA`, with no capacity (`max_entries` null) and `registered_count` 0) to check the category answers (BR-CMP-016).

The management integration tests use Espoon Kevätjudo 2027 with the referee need from section 2.1 and an optional select field `tatami` ("Tatami" in both languages, options "1" and "2"). To exercise concurrent edits, Heidi Laine is also given the Competition Manager role for this draft. The tests change its venue from Tapiolan judosali to Korson judosali or Hervannan liikuntahalli. The browser tests of moving entries make Leena Virtanen Competition Manager of Tampereen Talvijudo 2026, enter Eetu Lehtinen, Onni Heikkinen, Veeti Laine, Elias Salonen, Niilo Hakala and two seeded people born in 2013 there, move Leevi Järvinen's seeded entry, give P15 one free place and add the category P13-15; all of it is removed again. These changes apply only in the test database. The category edit tests save P15 with the weight classes from AC-CMP-010 and add an `OPEN` category (`Avoin` / `Open`) before reordering and removing it. They set and reorder the optional `tatami` field options and change the required flag. A separate edit test uses the AC-CMP-012 checkbox `training_camp` (`Harjoitusleiri` / `Training camp`) with value `true` on Sofia Lindqvist's seeded Tampereen Talvijudo 2026 entry. The tests of edits with entries make Heidi Laine a Competition Manager of Tampereen Talvijudo 2026, register Iida there, set T15 to 40 registered of 40, and add the required text field `coach_on_the_mat` (`Valmentaja matolla` / `Coach on the mat`).

The staff integration tests (AC-CMP-017) start Espoon Kevätjudo 2027 without Leena Virtanen: Kaisa Nieminen adds her as Competition Manager and Video Operator and marks her as primary contact, Leena adds Mikko Rantanen as JudoShiai Operator, and Heidi Laine is also made a Competition Manager. Leena is also made Video Operator and Competition Manager of Vantaan Kesäjudo 2027. These assignments apply only in the test database.

The creation tests use **Espoon Syysjudo 2027** (Muu, 2.10.2027, AC-CMP-005). They reuse the name and date for the KV, Kata and Team variants and for simultaneous requests. These drafts exist only in the test database.

The registration options tests give Aatu Mattila a guardian link from Ville Mattila, and Eetu Lehtinen a second one from Katja Salonen. They also let Elias Salonen block Tampereen Judo, request a membership in Vantaan Jukara and have the email elias.salonen@example.com. The entry tests let Sofia Lindqvist block Tampereen Judo. The delegation tests give Ville Mattila a link of each type and status to Aatu Mattila, and Aatu a guardian link from Katja Salonen. The expired status in that set is the expired request of these tests. They also insert Iida Lehtinen's coach link to Mikko Rantanen, which is shown by name and gives no rights (AC-ID-030). The seed has no coach link. The family list tests also make Ville Mattila a representative of Vantaan Jukara, give Tiina Koskinen a date of birth (the seed has none), move Iida Lehtinen’s and Aino Koskinen’s dates of birth to try the age limits, and use the invitation address koti@example.com. The "Add child" tests add a younger Eetu Lehtinen (14.3.2018), whom nobody matches, and the second Ella Koivisto of section 8 as a member of Nokian Judo. They also give Tiina Koskinen a date of birth, move Ville Mattila's and Ella Koivisto's dates of birth to the age limits, and make Vantaan Jukara a pending club. The `createEntries` tests give Aatu Mattila the same guardian link, remove Onni Heikkinen's date of birth, use the contact emails koti@example.com and toinen@example.com, and give Tampereen Talvijudo 2026 the AC-REG-011 select field `training_camp` and an optional text field `note` ("Note"). The entry change tests give Aatu Mattila the same guardian link, let Sofia Lindqvist block Tampereen Judo, make Leena Virtanen Competition Manager of Tampereen Talvijudo 2026 and Heidi Laine Competition Responsible of Pohjoisen Judokisat 2027, and give Tampereen Talvijudo 2026 a required checkbox `training_camp`, a text field `note` and a number field `grade_years`. They also make Sanna Lehtinen a Competition Manager of Tampereen Talvijudo 2026 and Pohjoisen Judokisat 2027, Noora Kinnunen, Riku Haapala and Ville Mattila Competition Managers of Pohjoisen Judokisat 2027, and Kaisa Nieminen a guardian of Eetu Lehtinen. They use the contact email koti@example.com. The tests of moving entries make Leena Virtanen Competition Manager and Heidi Laine Competition Responsible of Tampereen Talvijudo 2026. They enter Mikko's club members and Eetu Lehtinen there, also in categories other than their own, and move or remove dates of birth to have three people born in 2013 and to try the age limits. The tests of reading entries use the same guardian link, block, role, fields and contact email, remove Eetu Lehtinen's date of birth, and add Elias Salonen to his entry as a second participant. The own-login invitation tests invite Eetu Lehtinen at eetu.lehtinen@example.com and koti@example.com, make him a member of Tampereen Judo, give Iida Lehtinen a guardian, coach and trusted helper link to him, move his date of birth to try the age limit, and sign Lauri Peltonen up at the invited address. The family job tests move Kasper Ojala's, Iida Lehtinen's and Aino Koskinen's dates of birth to try the age limits. They record kasper.ojala@example.com, koti@example.com and other people's sign-in addresses as Kasper's or Iida's email, invite Kasper to his own login, and give Ville Mattila, Mikko Rantanen and Tiina Koskinen links or requests to them. The tests of entries per weight class make Leena Virtanen Competition Manager of Tampereen Talvijudo 2026, move P11’s entries between its classes and change their status to try empty, small, withdrawn and waiting classes. The tests of recorded openings of registrations make Sanna Lehtinen, Mikko Rantanen, Leena Virtanen, Antti Salo, Heidi Laine and Ville Mattila Administrators, Ville a representative of Vantaan Jukara and Oulun JK and Antti one of Oulun JK, and add Elias Salonen to Iida Lehtinen's entry as a second participant. The waiting-requests scenario of `AC-ADM-030` adds a pending request from Heidi Laine to be Topias Räsänen's guardian, which the seed doesn't have; it uses Tiina Koskinen's seeded request for Aino and Topias's seeded guardian Juha Räsänen. These changes apply only in the test database.

The management page browser tests give Lahden Marraskuun Judo 2026 the optional select field `tatami` ("Tatami", options "1" and "2") for the read-only view, and Espoon Kevätjudo 2027 19 optional text fields, "Kysymys 1" to "Kysymys 19", to try the limit of 20 extra fields (BR-CMP-018). They remove the fields again.

The browser tests run against the local database and put it back. They add Elsa Lehtinen from the “Add child” form, register her in Tampereen Talvijudo 2026, invite her to elsa.lehtinen+<number of the run>@example.com and remove her again. For `AC-ID-018` they set Tiina Koskinen’s request for Aino aside, give Tiina the date of birth 1.3.1985 and have them ask again. For `AC-REC-007` and `AC-REC-008` they change Iida's and Eetu's pictures and visibility and Iida's grade, and give Eetu his own login with eetu.lehtinen@example.com. The profile's integration tests do the same in the test database, lift the block of Saga Berg's guardian and move Iida's date of birth to try the age limit.

### 2.5 Entries of Vantaan Kesäjudo 2027

These four adults registered themselves. The other 26 of the 30 entrants are generated (section 2.7), so Sanna's children and Mikko's club members stay free to register.

| Competitor | Category | Weight | Club | Registered (UTC) |
|---|---|---|---|---|
| Mikko Rantanen | M Men | -81 | Tampereen Judo | 3.11.2026 |
| Jari Mäkelä | M Men | -90 | Turun Judoseura | 8.11.2026 |
| Leena Virtanen | N Women | -63 | Espoon JK | 12.11.2026 |
| Heidi Laine | N Women | -57 | Espoon JK | 15.11.2026 |

### 2.6 Other seeded entries

Times are UTC. The other counted entrants are generated (section 2.7). Kasper's and Leevi's entries give the organizers' list its flags (`AC-REG-101`): Kasper is too young for U21 men and Leevi's licence is not checked.

| Competitor | Competition | Category | Weight | Club | Registered by | Contact email |
|---|---|---|---|---|---|---|
| Iida Lehtinen | Lahden Marraskuun Judo 2026 | T15 U15 girls | -44 | Vantaan Jukara | Sanna (guardian), 20.10.2026 | Iida's |
| Sofia Lindqvist | Tampereen Talvijudo 2026 | T15 U15 girls | -48 | Tampereen Judo | Mikko (Club Representative), 10.11.2026 | Mikko's |
| Kasper Ojala | Tampereen Talvijudo 2026 | M21 U21 men | -73 | Tampereen Judo | Mikko (Club Representative), 10.11.2026 | Mikko's |
| Leevi Järvinen | Tampereen Talvijudo 2026 | P13 U13 boys | -46 | Tampereen Judo | Mikko (Club Representative), 10.11.2026 | Mikko's |
| Aino Koskinen | Savon Judo 2026 | T18 U18 girls | -57 | Seinäjoen JS | Aino, 20.9.2026 | Aino's |

The entries of Pohjoisen Judokisat 2027 are in section 8, and the named ones of Aurajoen Judo Open 2027 (testi: jonosta käsin) in section 8.2.

### 2.7 Generated entrants

The seed code (`packages/db/src/seed-entries.ts`) adds made-up competitors until every category has as many registered entries as section 2.3 counts. The result is the same on every run. Any resemblance of a generated name to a real person is coincidental.

- **Names:** a first name from the list of the category's gender and a surname from the surname list. No two generated competitors have the same name.
  - Men: Aapo, Arttu, Eemil, Eino, Elmeri, Iivari, Jesse, Julius, Kaarlo, Lenni, Matias, Niklas, Oskari, Otso, Paavo, Rasmus, Samuli, Toivo, Tuukka, Valtteri, Vilho, Väinö, Akseli, Aleksi
  - Women: Aada, Alina, Eeva, Elli, Fanni, Helmi, Iiris, Ilona, Janna, Kaisla, Lotta, Matilda, Milja, Nelli, Oona, Pihla, Tuuli, Unna, Vanamo, Veera, Vilma, Vuokko, Aino-Kaisa, Enni
  - Surnames: Haapakoski, Hiekkaniemi, Honkaharju, Kalliovaara, Kantolahti, Karhulampi, Kivisalmi, Koivuranta, Korpijoki, Kuusimäki, Lehtoniemi, Leppäkoski, Louhivaara, Mäntyharju, Metsälampi, Niittysaari, Pajuoja, Petäjäsalo, Pihlajamaa, Rantakallio, Saarikoski, Salmensuo, Suolahti, Tervaoja, Tuomikoski, Vaahterasalo, Vuorensola, Lepistöniemi, Kaislaranta, Hallamaa, Jokivarsi, Koskenniska, Muurainniemi, Notkola, Ojanperä, Paloharju, Riihisuo, Sammalkorpi, Tammivaara, Vesakoski
- **Long names**, to show how lists wrap, are entered first:

| Competitor | Competition | Category | Weight | Club |
|---|---|---|---|---|
| Maximilian-Alexander Kuusikoski-Hämäläinen | Lahden Marraskuun Judo 2026 | M | -60 | Hyvinkään Judoseura |
| Wilhelmiina-Katariina Uusitalo-Kuusikallio | Lahden Marraskuun Judo 2026 | T15 | -44 | Hämeenlinnan JS |
| Venkatasubramanian Ratnasingamoorthy | Lahden Marraskuun Judo 2026 | P15 | -46 | Gladiator Turku Judo-Samboseura |
| Anna-Sofia Järvenpää-Lindqvist | Lahden Marraskuun Judo 2026 | N | -57 | Vantaan Jukara |
| Kristian-Valdemar Vanhanen-Rautiainen | Lahden Marraskuun Judo 2026 | P11 | -30 | Kirkkonummen JS |
| Juhani-Aleksanteri Korkeakoski-Pitkäranta | Vantaan Kesäjudo 2027 | M | -81 | Gladiator Turku Judo-Samboseura |
| Aurora-Josefiina Niemelä-Vainionpää | Vantaan Kesäjudo 2027 | N | -63 | Lempäälän Syokonkan Judo |
| Benjamin-Oliver Ahlström-Myllykoski | Vantaan Kesäjudo 2027 | P15 | -55 | Loimaan Kamppailu-Urheilijat |
| Konsta-Aleksanteri Pöyhönen-Hiltunen | Vantaan Kesäjudo 2027 | P13 | -42 | Nokian Judo |
| Lakshmipriya Balasubramaniyan | Vantaan Kesäjudo 2027 | T15 | -44 | Gladiator Turku Judo-Samboseura |

- **Weight classes and clubs** rotate over the category's weight classes and over these clubs: Budokan, Vaasa · Chikara, H:ki · Espoon JK · Gladiator Turku Judo-Samboseura · Hämeenlinnan JS · Helsingin Judosport · Hyvinkään Judoseura · Joen Yawara, Joensuu · JS Sakura, Kuopio · Judo-Kan, Espoo · Jyväskylä Jigotai · Kirkkonummen JS · Kouvolan JS · Lahden JS · Meido-Kan, H:ki · Nokian Judo · Orimattilan JS · Oulun JK · Seinäjoen JS · Shinrai, Pirkkala · Tampereen Judo · Tikkurilan Judokat · Turun Judoseura · Vantaan Jukara
- **Date of birth:** the age in the competition year is 22–34 in M and N, 18–20 in M21 and N21, 15–17 in U18, 13–14 in U15, 11–12 in U13 and 9–10 in U11. Month and day vary.
- **Grade:** by age, from 6th kyu for the youngest to 3rd dan for adults. About one in seventeen has none.
- **Entry:** registered, nationality FIN. Kaisa Nieminen (Administrator) entered them as staff, and their licences are valid. The contact email is the competitor's `firstname.lastname@example.com`. Generated people have no account, club membership, guardian or phone number.

### 2.8 Turun Syysjudo 2026 — results to try

A completed competition with results of many kinds, for building and trying the results pages and the records of others than Aino. It is not used in the flows, and is apart from Savon Judo 2026 so that Aino's record (section 6) stays as it is.

Its name says that it has results, so that testers find it. For the same reason it is dated the day after Rovaniemen Joulujudo 2026: on staging, which uses the real date, it was the newest past competition when this was set. On the "today" of this data (22.11.2026) it is therefore in the upcoming list, although it is completed. The system itself can't complete a competition before its end date (`BR-CMP-022`): only the seed does, and only on that date. The other texts call it Turun Syysjudo 2026.

| Competition | Slug | Date | City | Area | Level | Tatami | Entrants |
|---|---|---|---|---|---|---|---|
| Turun Syysjudo 2026 (testi: tulokset) | `turun-syysjudo-2026` | Sun 20.12.2026 | Turku | Lounais-Suomi (southwest) | Muu | 3 | 101 |

It has the twelve default categories, and no venue, weigh-in or fee. The entrants are generated competitors of section 2.7 who are also entered here, in the same category and weight class and for the same club: 100 of those of Savon Judo 2026, and Oona Pihlajamaa of Lahden Marraskuun Judo 2026.

| M | M21 | P18 | P15 | P13 | P11 | N | N21 | T18 | T15 | T13 | T11 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 0 | 15 | 21 | 20 | 12 | 1 | 3 | 8 | 12 | 4 | 5 |

**Results:** 18 classes, 138 matches, 24 byes and 104 competitors. They are those of the trial run of JudoShiai, which are invented (`packages/db/seed/judoshiai/README.md` lists the cases), with Oona in Aino Koskinen's place. Milla Hyvönen, Pinja Kallio and Ronja Saarinen were added at the venue without an entry, so these results aren't linked to them and aren't in their records. `pnpm db:seed` and `pnpm db:reset` import them on the local stack from the folder `demo`, and staging gets them with its sample data.

| Try | Class |
|---|---|
| Knock-out with repechage | T18 -57 (8 competitors), P15 -50 (7), P18 (15), P13 (17) |
| One pool, two pools | T15 -36 (4); P11 -50 (6), P15 -66 (7) |
| Best of three | T13 -40, T13 -52 |
| Somebody withdrew from a pool, or didn't come to their last matches | T15 -63; T11 -25/36 |
| Not finished; not drawn | T15 -48, P15 -38; P11 -27 |
| One competitor | N -48 |
| Matches no category, because classes were joined or named at the venue | T11 -25/36, "P13 avoin", "P18 avoin" |

In records, Kaisla Koskenniska won T18 -57 with three wins, and Milja Mäntyharju won T11 -25/36 with three wins and a loss.

---

## 3. Mikko's club members — Tampereen Talvijudo 2026 (F5)

Competition year 2026. Proposed category = saved default if eligible, otherwise youngest eligible. The Weight column is the member's saved default weight class; no member has a saved default category. The members have no accounts, email addresses or phone numbers.

| Member | Born | Age (2026) | Grade | Proposed category | Weight | State |
|---|---|---|---|---|---|---|
| Onni Heikkinen | 18.2.2016 | 10 | 5th kyu | P11 U11 boys | -34 | ✓ |
| Veeti Laine | 7.6.2015 | 11 | 5th kyu | P11 U11 boys *(P13 also eligible)* | -38 | ✓ |
| Leevi Järvinen | 13.12.2013 | 13 | 4th kyu | P13 U13 boys | -46 | License not checked; already registered in the seed (section 2.6) |
| Elias Salonen | 23.4.2012 | 14 | 3rd kyu | P15 U15 boys | -50 | ✓ |
| Niilo Hakala | 30.8.2010 | 16 | 2nd kyu | P18 U18 boys | -66 | ✓ |
| Aatu Mattila | 12.12.2008 | 18 | 1st kyu | P18 U18 boys *(M21, M also eligible)* | -73 | ✓ |
| Kasper Ojala | 9.3.2009 | 17 | 1st kyu | **M21 U21 men** (chosen by coach) | -73 | ⚠ Too young for U21 men (min. 18); already registered in the seed (section 2.6) |
| Lauri Peltonen | 15.1.2000 | 26 | 1st dan | M Men | -81 | ✓ |
| Venla Tuominen | 4.9.2016 | 10 | 6th kyu | T11 U11 girls | -28 | ✓ |
| Emma Nieminen | 26.5.2014 | 12 | 5th kyu | T13 U13 girls | -36 | ✓ |
| Sofia Lindqvist | 11.10.2011 | 15 | 3rd kyu | T15 U15 girls *(T18, N21 also eligible)* | -48 | Already registered |
| Ella Koivisto | 3.7.2009 | 17 | 2nd kyu | T18 U18 girls | -57 | ✓ |
| Topias Räsänen | 19.1.2014 | 12 | 6th kyu | — | — | Membership **pending** — confirm first |
| Saga Berg | 8.4.2013 | 13 | 4th kyu | — | — | Not selectable — guardian has blocked club representatives |

**Guardians** (made up): each has an account and an active guardian link. They are not development sign-in shortcuts.

| Guardian | Born | Child |
|---|---|---|
| Juha Räsänen | 6.2.1983 | Topias Räsänen |
| Katja Salonen | 19.8.1984 | Elias Salonen |
| Nina Berg | 27.10.1986 | Saga Berg |
| Marjut Sorsa | 14.5.1978 | Kasper Ojala |

Marjut Sorsa's address is `marjut.sorsa@example.com`. She is Kasper Ojala's only guardian in the seed. He is 17 today, so she acts for him until his 18th birthday on 9.3.2027, when her link ends (`BR-ID-041`; the exact date of birth decides).

Every active guardian link in the seed, Sanna's and Marjut's included, began on 1.9.2026 with the verification method `created_person` and is valid until the child's 18th birthday. Tiina Koskinen's request for Aino was made on 18.11.2026.

Two more guardian requests wait for an Administrator in the 9b demo. Neither child has a guardian in force or a login.

| Requester | Child | Requested at (UTC) |
|---|---|---|
| Heidi Laine | Veeti Laine | 26.10.2026 09:00 |
| Petri Honkanen | Sofia Lindqvist | 18.11.2026 09:00 |

On a fresh local stack, run `pnpm bootstrap` and then `JUDOKISA_CLOCK=2026-11-22T10:00:00+02:00 pnpm dev` to see both requests within their 30-day decision window. The clock starts on the demo date and advances normally. On the real clock the requests have expired. The seed retains the same dates on every run.

**Age boundaries** (hard rule 4). "Age (2026)" is the competition year minus the birth year and decides category eligibility only. Guardian rules use the exact date of birth, on the day in question:

- **Aatu Mattila** is 17 today (22.11.2026) and turns 18 on 12.12.2026, the day of Tampereen Talvijudo 2026: guardian rights apply up to 11.12 and have ended on 12.12.
- **Leevi Järvinen** is 12 today and on the competition day, although 13 by birth year, and turns 13 the next day, 13.12.2026: until then the guardian acts for him.

---

## 4. Sanna registers her children — Tampereen Talvijudo 2026 (F4)

| Child | Proposed | Weight | Notes |
|---|---|---|---|
| Eetu Lehtinen (age 9 in 2026) | P11 U11 boys | -30 (saved default) | Contact: Sanna Lehtinen, 040 000 0001 *(example)*, sanna.lehtinen@example.com |
| Iida Lehtinen (age 14 in 2026) | T15 U15 girls | -44 (saved default) | Iida also sees the registration in her own account |

After submitting: "2 registrations confirmed" · email to Sanna · registrations appear in *My registrations* with "changes allowed until 5.12.2026".

---

## 5. Live today — Lahden Marraskuun Judo 2026 (F2)

3 tatami · Sanna follows **Eetu** and **Iida** (★ = followed).

### 5.1 Match list (as of 11:42)

| Tatami | # | Category | White | Blue | |
|---|---|---|---|---|---|
| 1 | **now** | P11 -30 | ★ **Eetu Lehtinen** (Vantaan Jukara) | Oliver Nyström (Kirkkonummen JS) | Eetu: **now on tatami 1** |
| 1 | 2 | P11 -30 | Joona Rautio (Lahden JS) | Max Holmberg (Shogun, Espoo) | |
| 1 | 3 | P11 -34 | Emil Kangas (Hyvinkään Judoseura) | Luka Pitkänen (Lahden JS) | |
| 2 | **now** | T13 -40 | Lumi Väisänen (Orimattilan JS) | Nella Rissanen (Kouvolan JS) | |
| 2 | 2 | T15 -44 | Siiri Hirvonen (Lahden JS) | Kerttu Ahonen (Riihimäen JS) | |
| 2 | 3 | T15 -44 | ★ **Iida Lehtinen** (Vantaan Jukara) | Alisa Kettunen (Tikkurilan Judokat) | Iida: **in 2 matches** |
| 3 | **now** | P15 -55 | Daniel Forsman (Judo-Kan, Espoo) | Eino Kemppainen (Lahden JS) | |
| 3 | 2 | M -73 | Juho Lampinen (Helsingin Judosport) | Ville Kärkkäinen (Hämeenlinnan JS) | |

Streams: Tatami 1 ● live · Tatami 2 ● live · Tatami 3 — offline (shows "stream not available").

**Video page seed** (BR-CMP-026, BR-CMP-027): layout `grid`, one stream. Tatami 2's live state above is for prototypes only; it has no sample address.

| Tatami | Stream URL |
|---|---|
| 1 | `https://www.youtube.com/live/P2Rsiwl2RYE` |

The cancelled Rovaniemen Joulujudo 2026 also has this address set for tatami 1; its video page is not shown (BR-CMP-005).

This is a real public YouTube video, chosen by the product owner. Don't put screenshots of it playing in issues or pull requests (hard rule 3).

### 5.2 Results so far

| Category | 1. | 2. | 3. | 3. |
|---|---|---|---|---|
| P11 -27 | Aleksi Vainio (Lahden JS) | Patrik Sjöberg (Kirkkonummen JS) | Otto Huttunen (Heinolan Judo) | Sisu Leppänen (Orimattilan JS) |
| T11 -25 | Minea Ruotsalainen (Kouvolan JS) | Ronja Kivelä (Lahden JS) | Isla Heino (Riihimäen JS) | — |

Recent matches: Aleksi Vainio beat Patrik Sjöberg by **Ippon** (throw, 1:12) · Ronja Kivelä beat Isla Heino by **Waza-ari** · Otto Huttunen beat Sisu Leppänen by **other** (hansoku-make).

---

## 6. Aino Koskinen — competitor record (F9)

### 6.1 Summary (public and personal)

| Competitions | 🥇 1st | 🥈 2nd | 🥉 3rd | Wins | Losses *(personal only)* | Win % *(personal only)* |
|---|---|---|---|---|---|---|
| 7 | 2 | 2 | 2 | 17 | 6 | 74 % |

**Wins by score:** Ippon 9 · Waza-ari 7 · Yuko 0 · Other 1 (hansoku-make)

### 6.2 Competition history

| Date | Competition | Category | Club | Place | W–L |
|---|---|---|---|---|---|
| 17.10.2026 | Savon Judo 2026 | T18 -57 | Seinäjoen JS | **1** | 3–0 |
| 14.3.2026 | Espoon Kevätjudo 2026 | T18 -52 | Seinäjoen JS | **3** | 2–1 |
| 18.10.2025 | Savon Judo 2025 | T15 -52 | Seinäjoen JS | **2** | 3–1 |
| 12.4.2025 | Pohjanmaan Kevätjudo 2025 | T15 -52 | Seinäjoen JS | 5 | 1–2 |
| 13.12.2024 | Tampereen Talvijudo 2024 | T15 -52 | Seinäjoen JS | **1** | 4–0 |
| 5.10.2024 | Vaasan Syysjudo 2024 | T13 -48 | Seinäjoen JS | **3** | 2–1 |
| 9.3.2024 | Pohjanmaan Kevätjudo 2024 | T13 -48 | Seinäjoen JS | **2** | 2–1 |

Savon Judo 2026 is in section 2. The other six are completed competitions of level Muu that the seed holds for this record only: each has just Aino's category and its default weight classes, and no entries, venue, weigh-in or fee.

| Competition | Date | City | Area |
|---|---|---|---|
| Espoon Kevätjudo 2026 | Sat 14.3.2026 | Espoo | Etelä-Suomi (south) |
| Savon Judo 2025 | Sat 18.10.2025 | Kuopio | Itä-Suomi (east) |
| Pohjanmaan Kevätjudo 2025 | Sat 12.4.2025 | Seinäjoki | Länsi-Suomi (west) |
| Tampereen Talvijudo 2024 | Fri 13.12.2024 | Tampere | Länsi-Suomi (west) |
| Vaasan Syysjudo 2024 | Sat 5.10.2024 | Vaasa | Länsi-Suomi (west) |
| Pohjanmaan Kevätjudo 2024 | Sat 9.3.2024 | Seinäjoki | Länsi-Suomi (west) |

### 6.3 Match history (personal)

All 23 counted matches, newest first. The seed has each as a finished match of the category in section 6.2. Aino is linked by her person ID, and so are the three opponents of section 6.4; every other opponent is only a name and a club.

| Date | Competition | Round | Opponent | Result | Score | Technique type |
|---|---|---|---|---|---|---|
| 17.10.2026 | Savon Judo 2026 | Final | Ronja Saarinen (JS Sakura, Kuopio) | Win | Ippon | throw |
| 17.10.2026 | Savon Judo 2026 | Semi-final | Pinja Kallio (Lahden JS) | Win | Waza-ari | throw |
| 17.10.2026 | Savon Judo 2026 | Quarter-final | Milla Hyvönen (Oulun JK) | Win | Ippon | hold-down |
| 14.3.2026 | Espoon Kevätjudo 2026 | Bronze | Julia Sundström (Espoon JK) | Win | Waza-ari | — |
| 14.3.2026 | Espoon Kevätjudo 2026 | Semi-final | Ronja Saarinen (JS Sakura, Kuopio) | Loss | Ippon | — |
| 14.3.2026 | Espoon Kevätjudo 2026 | Round 1 | Tilda Honkamäki (Nokian Judo) | Win | Ippon | — |
| 18.10.2025 | Savon Judo 2025 | Final | Milla Hyvönen (Oulun JK) | Loss | Waza-ari | — |
| 18.10.2025 | Savon Judo 2025 | Semi-final | Ronja Saarinen (JS Sakura, Kuopio) | Win | Waza-ari | — |
| 18.10.2025 | Savon Judo 2025 | Quarter-final | Selma Rautakorpi (Kouvolan JS) | Win | Waza-ari | — |
| 18.10.2025 | Savon Judo 2025 | Round 1 | Nea Kuparinen (Orimattilan JS) | Win | Ippon | — |
| 12.4.2025 | Pohjanmaan Kevätjudo 2025 | Repechage | Hilla Ahomäki (Hämeenlinnan JS) | Loss | Waza-ari | — |
| 12.4.2025 | Pohjanmaan Kevätjudo 2025 | Semi-final | Peppi Ketola (Tikkurilan Judokat) | Loss | Ippon | — |
| 12.4.2025 | Pohjanmaan Kevätjudo 2025 | Round 1 | Pinja Kallio (Lahden JS) | Win | Other (hansoku-make) | — |
| 13.12.2024 | Tampereen Talvijudo 2024 | Final | Julia Sundström (Espoon JK) | Win | Ippon | — |
| 13.12.2024 | Tampereen Talvijudo 2024 | Semi-final | Emilia Granholm (Budokan, Vaasa) | Win | Ippon | — |
| 13.12.2024 | Tampereen Talvijudo 2024 | Round 2 | Hilla Ahomäki (Hämeenlinnan JS) | Win | Waza-ari | — |
| 13.12.2024 | Tampereen Talvijudo 2024 | Round 1 | Selma Rautakorpi (Kouvolan JS) | Win | Ippon | — |
| 5.10.2024 | Vaasan Syysjudo 2024 | Bronze | Nea Kuparinen (Orimattilan JS) | Win | Ippon | — |
| 5.10.2024 | Vaasan Syysjudo 2024 | Semi-final | Peppi Ketola (Tikkurilan Judokat) | Loss | Waza-ari | — |
| 5.10.2024 | Vaasan Syysjudo 2024 | Round 1 | Tilda Honkamäki (Nokian Judo) | Win | Waza-ari | — |
| 9.3.2024 | Pohjanmaan Kevätjudo 2024 | Final | Julia Sundström (Espoon JK) | Loss | Ippon | — |
| 9.3.2024 | Pohjanmaan Kevätjudo 2024 | Semi-final | Selma Rautakorpi (Kouvolan JS) | Win | Waza-ari | — |
| 9.3.2024 | Pohjanmaan Kevätjudo 2024 | Round 1 | Emilia Granholm (Budokan, Vaasa) | Win | Ippon | *details not available* |

### 6.4 Head-to-head (personal)

| Opponent | Club | Matches | W | L | Last met |
|---|---|---|---|---|---|
| Ronja Saarinen | JS Sakura, Kuopio | 3 | 2 | 1 | 17.10.2026 |
| Milla Hyvönen | Oulun JK | 2 | 1 | 1 | 17.10.2026 |
| Pinja Kallio | Lahden JS | 2 | 2 | 0 | 17.10.2026 |

The three opponents linked to their results (made up). They have no account, club membership or entry in the seed:

| Opponent | Born | Club |
|---|---|---|
| Milla Hyvönen | 17.2.2010 | Oulun JK |
| Pinja Kallio | 8.9.2011 | Lahden JS |
| Ronja Saarinen | 25.6.2010 | JS Sakura, Kuopio |

**Older record with Yuko** (for the Yuko state): Lauri Peltonen (Tampereen Judo), 14.11.2015, beat Tuomas Lahtinen (Rauman JS Samurai) by **Yuko**. It is not seeded.

---

## 7. Referees — Espoon Kevätjudo 2027 staffing (F8)

Need **12** (at least 2 × A) · Accepted 7 · Maybe 2 · Invited (no reply) 3 · Declined 2 → **shortfall 3**

| Referee | License | Area | Status | This season |
|---|---|---|---|---|
| Kari Heinonen | A | South | Accepted | 9 |
| Marja Söderholm | A | South | Accepted | 6 |
| Timo Laaksonen | B | South | Accepted | 4 |
| Anu Pesonen | B | Southwest | Accepted | 5 |
| Henrik Wikström | C | South | Accepted | 2 |
| Riikka Kantola | C | South | Accepted | 3 |
| Sami Vuorinen | D | South | Accepted | 1 |
| Jari Mäkelä | B | Southwest | Maybe — "depends on work shift" | 7 |
| Outi Lindroos | C | Southeast | Maybe | 4 |
| Pekka Rautiainen | A | West | Invited — no reply (reminder sent) | 8 |
| Tuula Hämäläinen | C | South | Invited — no reply | 2 |
| Markus Ek | D | South | Invited — no reply | 0 |
| Johanna Kuusisto | B | East | Declined — "abroad" | 5 |
| Ilkka Paananen | B | South | Declined | 10 |

**Suggested referees** (available, no clash, few competitions this season): Niina Harju (B, South, 1) · Mikael Strand (C, South, 0) · Elina Toivonen (B, Southwest, 2).

**Jari's invitations:** Espoon Kevätjudo 2027 — Maybe (reply by 15.1.2027) · Tampereen Talvijudo 2026 — Accepted · Pohjoisen Judokisat 2027 — Declined · Open call: Judon SM-kilpailut 2027 — "Offer to referee".
**Jari's availability:** unavailable 20.–28.12.2026 and 6.–7.2.2027.

---

## 8. Other sample states

- **Waiting list:** Pohjoisen Judokisat 2027 — Iida Lehtinen is **3rd** on the T15 -44 waiting list (table below)
- **Guardian link pending:** Tiina Koskinen requested a link to Aino → waiting for Aino's approval
- **Club membership pending:** Topias Räsänen → Tampereen Judo (requested by his guardian)
- **Duplicate review:** "Ella Koivisto, 2009, Tampereen Judo" vs. "Ella Koivisto, 2009, Nokian Judo" — possible match
- **Result report:** "This is not me" — Kasper Ojala, Savon Judo 2026, P18 -73
- **Upload status (live):** Lahden Marraskuun Judo 2026 — JudoShiai connected, last update 11:41:58
- **Migrated person without date of birth:** referee Sami Vuorinen — "date of birth missing"

### 8.1 Pohjoisen Judokisat 2027 entries

The other competitors named here are made-up adults of Oulun JK with their own accounts (not sign-in shortcuts), who registered themselves. Iida was registered by Sanna. The waiting list is one list for the competition, in this order; the two registered competitors can withdraw.

| Competitor | Born | Category | Weight | State |
|---|---|---|---|---|
| Noora Kinnunen | 4.3.1998 | N Women | -63 | Registered |
| Joel Karppinen | 17.7.1995 | M Men | -73 | Registered |
| Riku Haapala | 22.1.2001 | M Men | -81 | Waiting list 1st |
| Anni Korhonen | 9.10.1999 | N Women | -57 | Waiting list 2nd |
| Iida Lehtinen | 2.8.2012 | T15 U15 girls | -44 | Waiting list 3rd |
| Tero Määttä | 14.5.1992 | M Men | -90 | Waiting list 4th |
| Sini Alatalo | 28.6.2003 | N Women | -70 | Waiting list 5th |
| Olli Kyllönen | 3.12.1997 | M Men | -66 | Waiting list 6th |

### 8.2 Aurajoen Judo Open 2027 (testi: jonosta käsin) entries

A level KV competition that promotes from the waiting list by hand, so that the country column and promotion can be tried. It has 12 places, 11 taken, and two on the waiting list, so one place is free. The other registered competitors are generated (section 2.7). The competitors below are made up, train in Finnish clubs and have no account; Antti Salo, the Competition Manager, entered them as staff. Nationality is a three-letter code.

| Competitor | Born | Nationality | Grade | Club | Category | Weight | State |
|---|---|---|---|---|---|---|---|
| Oskar Ekvall | 11.3.1999 | SWE | 1st dan | Budokan, Vaasa | M Men | -81 | Registered |
| Rasmus Tamm | 2.7.2001 | EST | 1st kyu | Meido-Kan, H:ki | M Men | -73 | Registered |
| Ingrid Solbakken | 19.9.2000 | NOR | 1st dan | Espoon JK | N Women | -63 | Registered |
| Mantas Petrauskas | 5.2.1996 | LTU | 2nd dan | Chikara, H:ki | M Men | -90 | Waiting list 1st |
| Petra Rinne | 23.8.1998 | FIN | 1st kyu | Turun Judoseura | N Women | -57 | Waiting list 2nd |
