// Generated from specs/api/openapi.yaml by scripts/generate.mjs. Do not edit;
// run `pnpm --filter @judokisa/api-client generate` after changing the contract.

export interface paths {
  "/accounts": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * @description Sign-up with a first-time profile (features/identity-accounts.md BR-ID-010, BR-ID-011).
     *     The credential is the access token of a new identity, which has no account yet. Creates
     *     the Person and an active account, sets the HttpOnly session cookie and returns an access
     *     token. Under 13 on the day by the exact date of birth, in Finnish time, the answer is 422
     *     `under_13_needs_guardian`: nothing is stored and the identity-service user is deleted
     *     (BR-ID-012). 409 `account_exists` when the identity already has an account. Identity
     *     claims (BR-ID-013) and claim invitation tokens are not accepted yet.
     */
    post: operations["createAccount"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/auth/local": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["signInLocalPersona"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/auth/local/email": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * @description Local development only: "Sign in with another email" (developer-experience.md §5.4).
     *     The address is trusted without a code. An address with an account signs in to it and
     *     sets the HttpOnly session cookie. A new address gets an access token for
     *     `createAccount` only, with `accountState` `needs_profile` and no cookie (BR-ID-010).
     */
    post: operations["signInLocalEmail"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/auth/local/jwks": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations["getLocalKeys"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/auth/local/personas": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations["listLocalPersonas"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/auth/refresh": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["refreshSession"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/auth/sign-out": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["signOut"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/categories/{categoryId}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        categoryId: components["parameters"]["CategoryId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Delete a category
     * @description A category that has entries in any status gets 409 `category_has_entries` (BR-CMP-017).
     */
    delete: operations["deleteCategory"];
    options?: never;
    head?: never;
    /**
     * Change a category
     * @description Weight classes are sent as the whole ordered list (BR-CMP-016). Removing a weight class that has
     *     entries gets 409 `category_has_entries`; other changes are allowed and re-evaluate eligibility
     *     flags (BR-CMP-017). Takes the category's version from `ManagedCategory.version`.
     */
    patch: operations["updateCategory"];
    trace?: never;
  };
  "/clubs": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * List and search clubs
     * @description Approved clubs, in Finnish alphabetical order of the display name, then ID. With
     *     `includePending`, also pending ones, told apart by `status`. Merged clubs are never
     *     listed (BR-CLB-001). No representatives or members. The same for every caller
     *     (BR-API-007). A malformed parameter, or a cursor older than 24 hours, gets 400
     *     `malformed_request`.
     */
    get: operations["listClubs"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competition-staff/{staffId}/primary-contact": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description A staff row's ID. */
        staffId: components["parameters"]["StaffId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Make a Competition Manager the primary contact
     * @description Current Competition Manager rows only (422 `not_a_competition_manager` otherwise); the previous primary contact is cleared
     *     (BR-CMP-024, BR-CMP-025). Competition Managers may not set it (403).
     */
    post: operations["setPrimaryContact"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competition-staff/{staffId}/remove": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description A staff row's ID. */
        staffId: components["parameters"]["StaffId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Remove a staff role
     * @description Ends the role at the account's next request; the row keeps `removedAt` as history. Removing the
     *     primary contact clears it (BR-CMP-024). A Competition Manager removes only the roles they may
     *     give (403 otherwise). An already removed role gets 409 `staff_already_removed`.
     */
    post: operations["removeCompetitionStaff"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * List public competitions for the calendar
     * @description Public competitions only: published or completed, or cancelled after having been published
     *     (BR-CMP-001). Drafts are never listed. The same for every caller (BR-API-007).
     *
     *     `when=upcoming` (the default): competitions that end today or later in Finnish time, sorted by
     *     start date, then name, then ID. `when=past`: the others, newest first (start date descending,
     *     then name, then ID). A cancelled competition stays in its list with status `cancelled`
     *     (BR-CMP-002). The calendar asks for 10 and pages through the rest with `cursor` (BR-CMP-003).
     *
     *     Filters combine with AND. `month` keeps competitions whose dates overlap the month; `q`
     *     matches the name or the city, ignoring case and accents. A malformed or unknown parameter
     *     value, or a cursor from another `when` or older than 24 hours, gets 400 `malformed_request`.
     */
    get: operations["listCompetitions"];
    put?: never;
    /**
     * Create a competition
     * @description Creates a draft (BR-CMP-006) of any level but KV; KV gets 422 `kv_needs_kv_operation` and is
     *     created with `createKvCompetition`. Needs name, level, `startsOn` and `endsOn`; everything else
     *     can be filled in later (BR-CMP-008). Gets the default categories unless copied or its level is
     *     Kata or Team (BR-CMP-010), and the standard draft info pages (BR-CMP-011, Q103). The slug is
     *     made from the name (BR-CMP-015). `copyFromCompetitionId` copies the previous edition
     *     (BR-CMP-012; `AC-CMP-007`, not built in slice 3). Idempotency-Key is required.
     */
    post: operations["createCompetition"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/cancel": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Cancel a competition
     * @description Cancels a draft or published competition with a reason, Finnish required (BR-CMP-021). Final:
     *     registration closes, nobody is promoted from the waiting list, entries keep their statuses. A
     *     competition that had been published sends NTF-CMP-001 and stays public with the reason
     *     (BR-CMP-001). A completed or cancelled competition gets 409 `invalid_status_change`.
     */
    post: operations["cancelCompetition"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/category-order": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    /**
     * Reorder a competition's categories
     * @description The body lists every category ID of the competition once, in the new order; anything else gets
     *     422.
     */
    put: operations["reorderCategories"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/complete": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Complete a competition
     * @description Completes a published competition on or after its `endsOn` in Finnish time (BR-CMP-022); before
     *     that, 409 `competition_not_ended`. Final; closes registration. A competition that is not
     *     published gets 409 `invalid_status_change`. The daily job completes the others 7 days after
     *     `endsOn` through the same handler, with no completing account.
     */
    post: operations["completeCompetition"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/entries": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    /**
     * A competition's entries for its organizers
     * @description Every entry of the competition in every status (BR-REG-101), for its Competition Managers,
     *     its Competition Responsibles and Administrators, with contact details, extra values, the
     *     registrant and the flags that are always current (BR-REG-102). Findings from Analyze are
     *     not included yet. The birth year is given, never the full date of birth.
     *
     *     In the order the entries were made (by ID), which does not change when an entry is edited.
     *     To sort and filter in the browser, read every page with `limit=200` and follow
     *     `nextCursor`; a competition has a few hundred entries. Filters combine. A cursor works only
     *     with the filters it was made with, otherwise 400. There is no search by name here: names
     *     are never sent in URLs (BR-API-006).
     *
     *     Any other signed-in caller gets 403, also for a competition that doesn't exist (Q93, Q132).
     */
    get: operations["listCompetitionEntries"];
    put?: never;
    /**
     * Register one or more entries
     * @description A batch of at most 100 entries. Each item is authorized and checked separately and gets its
     *     own result; a failed item does not fail the others (conventions §8). The answer is 200 even
     *     when items fail, and a failed item carries the problem that a single request would have got:
     *     404 `not_found` (a person the caller may not register), 409 `already_entered`
     *     (BR-REG-010), 422 `person_required` (no `personId`, e.g. a new person described instead,
     *     whatever other fields the item has; BR-REG-004), `club_not_a_membership` (BR-REG-005), `eligibility_warning` with the reasons
     *     in the item's `warnings` (BR-REG-007), or `validation_failed` naming the fields
     *     (BR-REG-012). Its field codes are `required`, `invalid_value`, `invalid_email`,
     *     `not_in_competition` (a category of another competition, or a kata or team category) and
     *     `not_in_category` (weight class); an issue about an extra field names its key in the param
     *     `field`. A missing date of birth is returned as the warning `date_of_birth_missing`
     *     and needs no acceptance (BR-REG-006). Pointers are into the request body, e.g. `/entries/0/weightClass`. A full
     *     category or competition is no error: the entry is `waitlisted` (BR-REG-013).
     *
     *     The whole request fails with 404 for a draft or unknown competition, 409
     *     `registration_not_open` outside the window (BR-REG-002), 409 `idempotency_key_reused`, 400
     *     without an `Idempotency-Key`, and 422 for a malformed body, an unknown field (in an item
     *     that has a `personId`) or more than 100 items. Staff late entries, registering over capacity, and kata and team entries are not
     *     accepted yet.
     *
     *     With `dryRun=true` nothing is saved and nobody is notified. Results carry no `id`, `status`
     *     says where the entry would go, and warnings are returned without needing
     *     `acceptWarnings`. The `Idempotency-Key` is then ignored.
     */
    post: operations["createEntries"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/extra-fields": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    /**
     * Replace a competition's extra field definitions
     * @description The whole ordered list (BR-CMP-018). Keys are unique; `select` needs options. Once the
     *     competition has entries, removing a field or changing its type gets 409 `extra_field_has_values`
     *     if the field has values. Removing a select option that has values gets the same response.
     *     A new required field leaves existing entries valid.
     */
    put: operations["replaceExtraFields"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/logistics": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Change a competition's logistics
     * @description Changes only the fields of `competition.edit_logistics` (features/competitions.md §3,
     *     BR-CMP-014); a field of another action gets 422 `unknown_field`. Lowering `tatamiCount` below a
     *     tatami with a stream gets 409 `tatami_has_stream` (BR-CMP-026). Allowed after completion and
     *     cancellation, audit-logged (BR-CMP-023).
     */
    patch: operations["updateCompetitionLogistics"];
    trace?: never;
  };
  "/competitions/{competitionId}/publish": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Publish a draft competition
     * @description Makes the draft public and sets `publishedAt` (BR-CMP-020). A setup that is not complete gets
     *     422 `publish_incomplete` with the missing items in `errors`. A competition that is not a draft
     *     gets 409 `invalid_status_change`; a published competition never returns to draft.
     */
    post: operations["publishCompetition"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/registration-options": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    /**
     * Who the caller may register, and in what
     * @description The persons the caller may register in this competition (BR-REG-001), each with the
     *     categories in eligibility order, the proposal, warnings and pre-filled contact details
     *     (BR-REG-008, BR-REG-009, BR-REG-011). Without `clubId`: the caller and the persons they act
     *     for. With `clubId`: the confirmed members of a club the caller represents who have not
     *     blocked it. With `personId`: that person only, if the caller may register them in any way,
     *     also as a Club Representative, a Competition Manager of this competition or an
     *     Administrator. `personId` and `clubId` together get 422; a person or club the caller does
     *     not cover gets 404. Only individual categories are offered.
     *     Also answered while registration is not open (`registrationState`), because changing an
     *     entry needs the same choices after it closes; `createEntries` enforces the window. A draft
     *     or unknown competition gets 404. Contact details follow
     *     authorization.md §8: a caller who may not see a minor's gets their own instead, whether or
     *     not the minor's exist (Q121).
     */
    get: operations["getRegistrationOptions"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/settings": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Change a competition's settings
     * @description Changes only the fields of `competition.edit_settings` (features/competitions.md §3,
     *     BR-CMP-014); a field of another action gets 422 `unknown_field`. Dates and times must be in order
     *     (BR-CMP-009; 422 naming the fields). Changing the level to or from KV also needs
     *     `competition.create_kv` (BR-CMP-007; 403). In a draft the slug follows the name (422 on a manual
     *     change, Q105). After publishing it changes only when `slug` is sent, and the old address redirects (BR-CMP-015). A slug that is
     *     taken, or the reserved `kv`, gets 422. Allowed after completion and cancellation, audit-logged
     *     (BR-CMP-023). Raising `maxEntries` in automatic promotion, or a change that makes promotion
     *     automatic (`waitlistPromotion` from manual to automatic, or a passed changes deadline moved
     *     later), registers the first of the waiting list in the free places at once (BR-REG-015).
     */
    patch: operations["updateCompetitionSettings"];
    trace?: never;
  };
  "/competitions/{competitionId}/staff": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    /**
     * List a competition's staff
     * @description Current staff rows by role: name, role and primary contact (BR-CMP-025). No contact details.
     *     Not public.
     */
    get: operations["listCompetitionStaff"];
    put?: never;
    /**
     * Give an account a role in a competition
     * @description Holders with scope `all` give any role; a Competition Manager gives only Competition
     *     Responsible, JudoShiai Operator and Video Operator in their own competition, others get 403
     *     (BR-CMP-024). One account holds each role once (409 `staff_role_exists`); an unknown or
     *     inactive account gets 422. Takes effect at the account's next request. Idempotency-Key is
     *     required.
     */
    post: operations["addCompetitionStaff"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/staff-candidates/search": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Find accounts to add as staff
     * @description `q` is an exact notification email or a name (every word found in the name, case and accents
     *     ignored). Returns up to 20 active accounts with name, club and birth year only, never contact
     *     details (BR-CMP-024). The search text is personal data: it is sent in the body, not the URL
     *     (conventions §8), and never logged (features/competitions.md §9).
     */
    post: operations["searchStaffCandidates"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionKey}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The competition overview
     * @description What the competition page's overview shows (BR-CMP-004) and which tabs the page has
     *     (BR-CMP-005). `competitionKey` is the competition ID or its slug. A competition that is not
     *     public (BR-CMP-001), and an unknown key, get the same 404. The same for every caller
     *     (BR-API-007).
     */
    get: operations["getCompetition"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionKey}/categories": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * List a competition's categories and weight classes
     * @description The categories of a public competition (BR-CMP-001) in display order, each with its weight
     *     classes, registered count and capacity (BR-CMP-016). All of them on one page, so
     *     `nextCursor` is null. A competition that is not public, or does not exist, gets 404. The
     *     same for every caller (BR-API-007).
     */
    get: operations["listCompetitionCategories"];
    put?: never;
    /**
     * Add a category to a competition
     * @description Adds a category with its ordered weight classes at the end of the list (BR-CMP-016). For this
     *     operation `competitionKey` must be the competition's ID. Changes the competition's version, so
     *     it takes the competition's `If-Match`.
     */
    post: operations["createCategory"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionKey}/competitors": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The public competitor list
     * @description Registered entries of a public competition by category and weight class (BR-REG-024):
     *     names, club, nationality, grade and year of birth (Q130, working assumption), never the full
     *     date of birth, contact details or account or person IDs. Waitlisted entries are counted, not named (BR-REG-016). The counts are those of the
     *     competition and its categories. Categories are in display order, weight classes in the
     *     category's order, competitors by last and first name. One document, not paginated: the
     *     Competitors tab shows every category at once. A competition that is not public, is
     *     cancelled, or does not exist, gets 404 (BR-CMP-005). The same for every caller (BR-API-007).
     */
    get: operations["listPublicCompetitors"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionKey}/video": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Get a competition's video page
     * @description The video page of a public competition (BR-CMP-001): its layout, one stream per tatami that
     *     has one, in tatami order, and the blocks shown next to the streams (BR-CMP-026, BR-CMP-027).
     *     Each stream carries the player address Judokisa derived from the stored URL; YouTube
     *     players use youtube-nocookie.com and Vimeo players `dnt=1`. Clients load a player only
     *     after the viewer starts it (BR-PRV-013). A competition that is not public, is cancelled
     *     (BR-CMP-005), or does not exist, gets 404. The same for every caller (BR-API-007).
     */
    get: operations["getCompetitionVideo"];
    /**
     * Set a competition's video page
     * @description Layout and one stream per tatami (BR-CMP-026, BR-CMP-027). Streams are the whole list: a tatami
     *     left out has no stream. A tatami above 4 or above `tatamiCount`, or a URL that is not https on
     *     YouTube or Vimeo, gets 422. Blocks next to the streams wait for info page blocks and must be
     *     empty until then. For this operation `competitionKey` must be the competition's ID. Allowed
     *     after completion and cancellation, so recordings can replace live streams (BR-CMP-023).
     */
    put: operations["updateCompetitionVideo"];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/kv": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Create a KV competition
     * @description As `createCompetition`, with the level KV (BR-CMP-006). Copying a KV competition also uses this
     *     operation (BR-CMP-012). The body's `level` must be KV or left out.
     */
    post: operations["createKvCompetition"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/entries/{entryId}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        entryId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    /**
     * One entry (registration)
     * @description An entry the caller covers for `registration.view`: through a participant (themselves or a
     *     person they act for, or a confirmed member of their club who has not blocked it), through
     *     the entry's competition (staff), or as an Administrator (authorization.md §5.1). Every
     *     other caller, and an ID that does not exist or is not a UUID, gets the same 404
     *     (BR-AUTH-015). `contact` is left out for callers who may not see it (authorization.md §8,
     *     "Entry contact").
     */
    get: operations["getEntry"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Change an entry
     * @description The registrant side changes category, weight class and extra values until
     *     `changesAllowedUntil`, later 409 `changes_closed`, and contact details until the
     *     competition ends, later 409 `competition_ended` (BR-REG-017). Once the competition is
     *     completed or cancelled every change by the registrant side gets 409 `competition_ended`;
     *     its Competition Managers and Administrators may still correct details, but nobody changes
     *     the status (BR-REG-020). They are not bound by the deadlines (BR-REG-103). A request with
     *     any field the caller may not change now is refused as a whole. A withdrawn or removed entry gets 409 `invalid_status_change`.
     *     Moving to a category without a free place gets 409 `category_full` (BR-REG-018; joining its
     *     waiting list is not offered yet), and to one the person is already in 409
     *     `already_entered`. The weight class must be one of the category's: a new category without
     *     that label needs `weightClass` too, otherwise 422 `validation_failed`. A change that leaves an eligibility issue in a new category needs
     *     `acceptWarnings`, otherwise 422 `eligibility_warning` (BR-REG-007) with the reasons in
     *     `errors`, each at `/categoryId` with the code and params of an EntryWarning. With `dryRun=true`
     *     nothing is saved, no warning needs accepting, and the entry is returned as it would
     *     become, with its current version. A category change may promote from the waiting list
     *     (BR-REG-015), also the changed entry itself. A caller who sees the entry but may not change
     *     it, such as a Competition Responsible, gets 403; one who may not see it gets 404.
     */
    patch: operations["updateEntry"];
    trace?: never;
  };
  "/entries/{entryId}/promote": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        entryId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Promote an entry from the waiting list
     * @description A Competition Manager of the entry's competition or an Administrator registers a waitlisted
     *     entry, in any order, while both the competition and the category have a free place
     *     (BR-REG-104). Otherwise 409 `no_free_place`; registering over capacity is not offered yet.
     *     While the competition promotes automatically and changes are open, 409
     *     `automatic_promotion`: the list's order decides (BR-REG-015). An entry that isn't
     *     waitlisted gets 409 `invalid_status_change`, and one of a completed or cancelled
     *     competition 409 `competition_ended`. The registrant side is told (NTF-REG-003).
     */
    post: operations["promoteEntry"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/entries/{entryId}/withdraw": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        entryId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Withdraw an entry
     * @description The registrant side withdraws a registered entry until `changesAllowedUntil`, or a
     *     waitlisted entry until the competition starts (BR-REG-019), later 409 `changes_closed`;
     *     Competition Managers and Administrators at any time (BR-REG-103). Everyone gets 409
     *     `competition_ended` once the competition is completed or cancelled (BR-REG-020). An entry already withdrawn or
     *     removed gets 409 `invalid_status_change`. Withdrawn is final. A freed place may promote
     *     the first of the waiting list (BR-REG-015). A caller who sees the entry but may not change
     *     it gets 403; one who may not see it gets 404.
     */
    post: operations["withdrawEntry"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/manage/competitions": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * List the competitions the caller manages
     * @description The competitions the caller may manage, drafts included (BR-CMP-001): every competition for a
     *     caller granted `competition.view_manage` with scope `all`, otherwise those on whose staff
     *     the caller holds a role granted it. Filtered in the query (BR-AUTH-016), so the list holds
     *     only competitions the caller could open on their management pages. A signed-in caller who
     *     manages none gets 404.
     *
     *     With `staff=me` the list is narrowed to the competitions on whose staff the caller holds a
     *     role, whatever their global roles; "Tehtävät" uses this. A caller who may manage some
     *     competition but holds no staff role in any that matches gets an empty list, not 404.
     *
     *     Order, `when`, filters, paging and errors as in `listCompetitions`, plus `status` and
     *     `staff`.
     */
    get: operations["listManagedCompetitions"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/manage/competitions/{competitionId}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    /**
     * Get a competition for its managers
     * @description Every field of a competition of any status, its categories (with each category's version),
     *     extra field definitions, referee need, video settings and the setup checklist: the publish
     *     requirements of BR-CMP-020 that are not met, and what the caller may do with the entries
     *     (`entryRights`). The ETag is the competition's version, which every
     *     setup edit except a category's own changes (conventions §7). A competition the caller may not
     *     manage gets 404 (BR-CMP-001).
     */
    get: operations["getManagedCompetition"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/me": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations["getMyAccount"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/me/entries": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * My registrations
     * @description Every entry the caller sees as the registrant side (BR-REG-022, BR-REG-023), in any status.
     *     `upcoming` (the competition has not ended, in Finnish time) is ordered by competition start
     *     date, earliest first; `past` latest first; ties by entry ID. Items are exactly what
     *     `getEntry` returns to the caller. Staff see a competition's entries in its own list, not
     *     here.
     */
    get: operations["listMyEntries"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/me/sign-out-everywhere": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["signOutEverywhere"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/persons/{personId}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * @description Enters a missing date of birth (BR-ID-023, AC-ID-011), by the person themselves or a
     *     guardian. The only field accepted yet is `dateOfBirth`, and only while it is empty:
     *     changing a set date of birth answers 403. The other profile fields come with profile
     *     editing (F6, BR-ID-022). This operation is served to a caller whose own date of birth
     *     is missing; every other operation answers them 409 `date_of_birth_required`.
     */
    patch: operations["updatePerson"];
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    /**
     * @description Geographic area (requirements §5 Geographic Areas).
     * @enum {string}
     */
    Area: "southwest" | "west" | "north" | "east" | "southeast" | "south";
    /** @description One item's outcome in a batch operation; the batch never fails as a whole for one bad item (conventions §8). */
    BatchItemResult: {
      id?: components["schemas"]["Uuid"];
      /** @description Position of the item in the request. */
      index: number;
      /** @enum {string} */
      outcome: "succeeded" | "failed";
      problem?: components["schemas"]["Problem"];
      warnings?: components["schemas"]["Warning"][];
    };
    CancelCompetition: {
      /** @description Public text, Finnish required (BR-CMP-021). No personal data. */
      reason: components["schemas"]["LText"];
    };
    /**
     * @description A category of a competition (domain-model.md §4). Ages are by birth year: the year of the
     *     competition's `startsOn` minus the birth year (BR-CMP-019); null is no limit.
     *     `weightClasses` are labels such as `-66`, `+100` or `open`, lightest first, and empty for
     *     kata and team categories. `maxEntries` is null when the category has no capacity.
     */
    Category: {
      /** @example P15 */
      code: string;
      /** @enum {string} */
      entryType: "individual" | "kata" | "team";
      /** @enum {string} */
      gender: "men" | "women" | "both";
      id: components["schemas"]["Uuid"];
      maxAge: number | null;
      maxEntries: number | null;
      minAge: number | null;
      name: components["schemas"]["LText"];
      registeredCount: number;
      weightClasses: string[];
    };
    /** @description A category (BR-CMP-016). `weightClasses` lightest first; empty for kata and team. */
    CategoryInput: {
      code: string;
      /** @enum {string} */
      entryType: "individual" | "kata" | "team";
      /** @enum {string} */
      gender: "men" | "women" | "both";
      maxAge?: number | null;
      maxEntries?: number | null;
      minAge?: number | null;
      name: components["schemas"]["LText"];
      weightClasses: string[];
    };
    CategoryList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["Category"][];
    };
    CategoryOrder: {
      categoryIds: components["schemas"]["Uuid"][];
    };
    /** @description Fields of `CategoryInput` that change, except `entryType`. */
    CategoryPatch: {
      code?: string;
      /** @enum {string} */
      gender?: "men" | "women" | "both";
      maxAge?: number | null;
      maxEntries?: number | null;
      minAge?: number | null;
      name?: components["schemas"]["LText"];
      weightClasses?: string[];
    };
    ClubList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["ClubSummary"][];
    };
    ClubRef: {
      id: components["schemas"]["Uuid"];
      name: string;
    };
    /** @description A club in the public list. Never carries representatives or members (BR-CLB-001). */
    ClubSummary: {
      /** @description ISO 3166-1 alpha-2 country code. */
      country: string;
      id: components["schemas"]["Uuid"];
      /** @description The display name (not translated). */
      name: string;
      /**
       * @description `pending` clubs are not confirmed by the federation (listed only with `includePending`).
       * @enum {string}
       */
      status: "approved" | "pending";
    };
    /** @description An entry as the competition's organizers see it in their list (BR-REG-101). */
    CompetitionEntry: {
      /**
       * @description The caller may change category, weight class and extra values now. This and the two
       *     below are false for a Competition Responsible (BR-REG-103).
       */
      canChangeCategory: boolean;
      canChangeContact: boolean;
      canWithdraw: boolean;
      category: {
        code: string;
        /** @enum {string} */
        entryType: "individual" | "kata" | "team";
        id: components["schemas"]["Uuid"];
        name: components["schemas"]["LText"];
      };
      /** @description The club the entry competes for. */
      club: components["schemas"]["ClubRef"] | null;
      contact: components["schemas"]["ContactDetails"];
      extraValues: components["schemas"]["ExtraValue"][];
      flags: components["schemas"]["EntryFlag"][];
      id: components["schemas"]["Uuid"];
      participants: {
        /** @description Year only. */
        birthYear: number | null;
        /** @description The club at registration. */
        club: components["schemas"]["ClubRef"] | null;
        firstName: string;
        /** @description The grade at registration. */
        grade: string | null;
        lastName: string;
        /** @enum {string} */
        licenseStatus: "unchecked" | "valid" | "invalid";
        /** @description IOC code. */
        nationality: string;
        personId: components["schemas"]["Uuid"];
        position: number;
      }[];
      /** @description Place on the competition's waiting list while waitlisted (BR-REG-016). */
      queuePosition: number | null;
      /** @description The registrant and on whose behalf they registered. */
      registeredBy: {
        name: string;
        /** @enum {string} */
        via: "self" | "guardian" | "coach" | "trusted_helper" | "club_representative" | "staff";
      };
      status: components["schemas"]["EntryStatus"];
      /** @description The entry's version, for `If-Match` on updateEntry, withdrawEntry and promoteEntry. */
      version: string;
      /** @example -44 */
      weightClass: string | null;
    };
    CompetitionEntryList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["CompetitionEntry"][];
    };
    /**
     * @description Competition level (requirements §5 Competition Levels).
     * @enum {string}
     */
    CompetitionLevel: "SM" | "NSM" | "SC" | "FJO" | "KV" | "StarttiCup" | "Kata" | "Team" | "Muu";
    CompetitionList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["CompetitionSummary"][];
    };
    /** @description The fields of `competition.edit_logistics`; send only those that change. */
    CompetitionLogisticsPatch: {
      city?: string | null;
      matchDurationMinutes?: number | null;
      /** @description The whole list of per-level needs (domain-model.md §4 CompetitionRefereeNeed). */
      refereeNeed?: components["schemas"]["RefereeNeed"][];
      refereeTarget?: number | null;
      streetAddress?: string | null;
      tatamiCount?: number | null;
      venueName?: string | null;
    };
    /**
     * @description The competition overview (features/competitions.md §5 "Overview", BR-CMP-004). Times are UTC;
     *     the client shows them in Finnish time. `referees` is null when no referee target is set.
     *     `cancellationReason` is set only for a cancelled competition. `previousEdition` is set only
     *     when the previous edition is public. `tabs` lists the tabs to show (BR-CMP-005).
     */
    CompetitionOverview: {
      area: components["schemas"]["Area"] | null;
      cancellationReason: components["schemas"]["LText"] | null;
      changesAllowedUntil: components["schemas"]["Timestamp"] | null;
      city: string | null;
      endsOn: components["schemas"]["Date"];
      entryFee: components["schemas"]["LText"] | null;
      id: components["schemas"]["Uuid"];
      level: components["schemas"]["CompetitionLevel"];
      maxEntries: number | null;
      /** @description Not translated (domain-model.md §4). */
      name: string;
      paymentInstructions: components["schemas"]["LText"] | null;
      previousEdition: {
        name: string;
        slug: string;
      } | null;
      referees: {
        /** @description Accepted referee invitations. */
        accepted: number;
        target: number;
      } | null;
      /** @description Registered entries, not counting the waiting list. */
      registeredCount: number;
      registrationClosesAt: components["schemas"]["Timestamp"] | null;
      registrationOpensAt: components["schemas"]["Timestamp"] | null;
      registrationState: components["schemas"]["RegistrationState"];
      slug: string;
      startsOn: components["schemas"]["Date"];
      /**
       * @description Public statuses only (BR-CMP-001).
       * @enum {string}
       */
      status: "published" | "cancelled" | "completed";
      streetAddress: string | null;
      tabs: components["schemas"]["CompetitionTab"][];
      tatamiCount: number | null;
      venueName: string | null;
      weighIn: components["schemas"]["LText"] | null;
    };
    /**
     * @description The fields of `competition.edit_settings`; send only those that change, `null` clears an
     *     optional one. Categories and extra fields have their own operations.
     */
    CompetitionSettingsPatch: {
      area?: components["schemas"]["Area"] | null;
      changesAllowedUntil?: components["schemas"]["Timestamp"] | null;
      endsOn?: components["schemas"]["Date"];
      entryFee?: components["schemas"]["NullableLText"];
      level?: components["schemas"]["CompetitionLevel"];
      maxEntries?: number | null;
      name?: string;
      openCall?: boolean;
      paymentInstructions?: components["schemas"]["NullableLText"];
      previousEditionId?: components["schemas"]["Uuid"] | null;
      refereeReplyDays?: number | null;
      registrationClosesAt?: components["schemas"]["Timestamp"] | null;
      registrationOpensAt?: components["schemas"]["Timestamp"] | null;
      slug?: string;
      startsOn?: components["schemas"]["Date"];
      /** @enum {string} */
      waitlistPromotion?: "automatic" | "manual";
      weighIn?: components["schemas"]["NullableLText"];
    };
    /**
     * @description The competition's life cycle (domain-model.md §4). Only managers see `draft`.
     * @enum {string}
     */
    CompetitionStatus: "draft" | "published" | "cancelled" | "completed";
    /** @description A competition in the calendar list (features/competitions.md §5 "Competition list"). */
    CompetitionSummary: {
      area: components["schemas"]["Area"] | null;
      city: string | null;
      endsOn: components["schemas"]["Date"];
      id: components["schemas"]["Uuid"];
      level: components["schemas"]["CompetitionLevel"];
      /** @description Not translated (domain-model.md §4). */
      name: string;
      registrationClosesAt: components["schemas"]["Timestamp"] | null;
      registrationOpensAt: components["schemas"]["Timestamp"] | null;
      registrationState: components["schemas"]["RegistrationState"];
      /** @description The competition's address, `/kilpailut/<slug>` (BR-CMP-015). */
      slug: string;
      startsOn: components["schemas"]["Date"];
      /**
       * @description Public statuses only (BR-CMP-001).
       * @enum {string}
       */
      status: "published" | "cancelled" | "completed";
    };
    /**
     * @description A tab of the competition page (BR-CMP-005), in the order the page shows them.
     * @enum {string}
     */
    CompetitionTab:
      "overview" | "info" | "competitors" | "registration" | "match_list" | "results" | "video";
    /** @description A competition's video page (features/competitions.md §4 getCompetitionVideo). */
    CompetitionVideo: {
      /**
       * @description Info page blocks shown next to the streams (BR-CMP-027; features/info-pages.md). Always
       *     empty until info pages are built.
       */
      blocks: Record<string, never>[];
      competitionId: components["schemas"]["Uuid"];
      /** @description Not translated (domain-model.md §4). */
      competitionName: string;
      layout: components["schemas"]["VideoLayout"];
      /** @description In tatami order. Empty when no stream is set. */
      streams: components["schemas"]["VideoStream"][];
    };
    /** @description An entry's contact email and phone (BR-REG-011). Personal data. */
    ContactDetails: {
      email: string | null;
      phone: string | null;
    };
    /**
     * Format: date
     * @example 2026-12-12
     */
    Date: string;
    /**
     * @description An entry (domain-model.md §5) as its registrant side and the competition's staff see it.
     *     `warnings` are EntryWarnings, derived when read (domain-model.md §11).
     */
    Entry: {
      /** @description The caller may change category, weight class and extra values now (BR-REG-017). */
      canChangeCategory: boolean;
      canChangeContact: boolean;
      /** @description BR-REG-019. */
      canWithdraw: boolean;
      category: {
        code: string;
        /** @enum {string} */
        entryType: "individual" | "kata" | "team";
        id: components["schemas"]["Uuid"];
        name: components["schemas"]["LText"];
      };
      categoryId: components["schemas"]["Uuid"];
      club: components["schemas"]["ClubRef"] | null;
      /** Format: uuid */
      clubId: string | null;
      competition: {
        /**
         * @description As the organizer set it; null when not set (Q129). `canChangeCategory` and
         *     `canWithdraw` tell what the caller may do now.
         */
        changesAllowedUntil: components["schemas"]["Timestamp"] | null;
        city: string | null;
        endsOn: components["schemas"]["Date"];
        id: components["schemas"]["Uuid"];
        name: string;
        slug: string;
        startsOn: components["schemas"]["Date"];
        status: components["schemas"]["CompetitionStatus"];
      };
      competitionId: components["schemas"]["Uuid"];
      contact?: components["schemas"]["ContactDetails"];
      /**
       * @description For everyone who sees the entry: whoever may change the values must see them, and
       *     BR-REG-021 restricts only the contact details.
       */
      extraValues: components["schemas"]["ExtraValue"][];
      id: components["schemas"]["Uuid"];
      participants: {
        /**
         * Format: uuid
         * @description The club at registration
         */
        clubId: string | null;
        firstName: string;
        lastName: string;
        /** @description IOC code. */
        nationality: string;
        personId: components["schemas"]["Uuid"];
        position: number;
      }[];
      /** @description Place on the competition's waiting list while waitlisted (BR-REG-016). */
      queuePosition: number | null;
      /** @description The registrant, shown to whoever sees the entry (BR-REG-023). */
      registeredBy: {
        name: string;
        /** @enum {string} */
        via: "self" | "guardian" | "coach" | "trusted_helper" | "club_representative" | "staff";
      };
      status: components["schemas"]["EntryStatus"];
      /** @description The entry's version, for `If-Match` on updateEntry, withdrawEntry and promoteEntry. */
      version: string;
      warnings: components["schemas"]["EntryWarning"][];
      /** @example -44 */
      weightClass: string | null;
    };
    EntryBatchResult: {
      results: components["schemas"]["EntryItemResult"][];
    };
    /**
     * @description A flag that organizers see on an entry; it never blocks anything (BR-REG-102). `age` and
     *     `gender`: a participant is not eligible for the category. `dob_missing`: a participant has
     *     no date of birth. `licence_invalid` and `licence_unchecked`: a participant's licence status.
     *     `extra_missing`: a required extra field has no value. `pending_confirmation`: a kata pair
     *     waits for the partner's side.
     * @enum {string}
     */
    EntryFlag:
      | "age"
      | "gender"
      | "dob_missing"
      | "licence_invalid"
      | "licence_unchecked"
      | "extra_missing"
      | "pending_confirmation";
    EntryItemResult: components["schemas"]["BatchItemResult"] & {
      queuePosition?: number | null;
      /** @enum {string} */
      status?: "registered" | "waitlisted";
    };
    EntryList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["Entry"][];
    };
    /** @description Send only what changes. `extraValues` replaces the whole list. */
    EntryPatch: {
      /** @default false */
      acceptWarnings: boolean;
      categoryId?: components["schemas"]["Uuid"];
      /** Format: email */
      contactEmail?: string;
      contactPhone?: string | null;
      extraValues?: components["schemas"]["ExtraValue"][];
      weightClass?: string;
    };
    /**
     * @description What the caller may do with every entry of the competition, by the permission matrix alone:
     *     to show or leave out the entries and their actions. Not part of the competition's `version`.
     *     An entry's own state and the competition's can still refuse an action, and every operation
     *     checks its own permission.
     */
    EntryRights: {
      /** @description Change and withdraw entries (BR-REG-103). */
      canEdit: boolean;
      /** @description Promote from the waiting list by hand (BR-REG-104). */
      canPromote: boolean;
      /** @description See every entry (BR-REG-101). */
      canView: boolean;
    };
    /**
     * @description domain-model.md §10.2.
     * @enum {string}
     */
    EntryStatus: "pending_confirmation" | "registered" | "waitlisted" | "withdrawn" | "removed";
    /**
     * @description A Warning with one of these codes and `params`, the same wherever an entry or a category
     *     choice is shown (domain-model.md §11):
     *     `age_ineligible` (`minAge`, `maxAge`: null for no limit; `year`: the competition year),
     *     `gender_ineligible` (`gender`: the category's, `men` or `women`),
     *     `date_of_birth_missing`, and `extra_missing` (`field`: the key of a required extra field
     *     without a value; only on saved entries). The first two need `acceptWarnings`
     *     (BR-REG-007). No param carries the person's age or anything else about them.
     */
    EntryWarning: components["schemas"]["Warning"] & {
      /**
       * @example age_ineligible
       * @example gender_ineligible
       * @example date_of_birth_missing
       * @example extra_missing
       */
      code?: string;
    };
    /** @description An extra question on the registration form (BR-CMP-018). */
    ExtraFieldDefinition: {
      /** @description True when entries have a value for it (BR-CMP-018). */
      readonly hasValues?: boolean;
      key: string;
      label: components["schemas"]["LText"];
      /** @description Required and nonempty for `select`, absent otherwise. Finnish option labels are unique within the field (Q106). */
      options?: components["schemas"]["LText"][];
      required: boolean;
      /** @enum {string} */
      type: "text" | "number" | "select" | "checkbox";
    };
    ExtraFieldList: {
      items: components["schemas"]["ExtraFieldDefinition"][];
    };
    /**
     * @description The value of one extra field (BR-REG-012). A `select` value is the option's Finnish label,
     *     a `checkbox` value a boolean.
     */
    ExtraValue: {
      key: string;
      value: string | number | boolean;
    };
    FieldIssue: {
      code: string;
      params?: components["schemas"]["MessageParams"];
      /** @description JSON Pointer (RFC 6901) into the request body, e.g. `/weightClass`. */
      pointer: string;
    };
    FirstTimeProfile: {
      dateOfBirth: components["schemas"]["Date"];
      firstName: string;
      /** @enum {string} */
      gender: "woman" | "man" | "unspecified";
      lastName: string;
    };
    /** @description Returned with 202 for work that takes long, such as a data export. Poll its `Location`. */
    Job: {
      createdAt: components["schemas"]["Timestamp"];
      finishedAt?: components["schemas"]["Timestamp"];
      id: components["schemas"]["Uuid"];
      problem?: components["schemas"]["Problem"];
      /**
       * Format: uri-reference
       * @description Where the result is, once succeeded.
       */
      resultLocation?: string;
      /** @enum {string} */
      status: "queued" | "running" | "succeeded" | "failed";
    };
    /** @enum {string} */
    Language: "fi" | "en";
    LocalEmailSignIn: {
      accessToken: string;
      /**
       * @description `needs_profile`: call `createAccount` with this token. `needs_date_of_birth`: signed
       *     in, but the Person has no date of birth; other operations answer 409
       *     `date_of_birth_required` until `updatePerson` enters it (BR-ID-023).
       * @enum {string}
       */
      accountState: "active" | "needs_profile" | "needs_date_of_birth";
    };
    LocalKeys: {
      keys: {
        [key: string]: unknown;
      }[];
    };
    LocalPersonas: {
      items: {
        /** @description What this persona can do, as display text only. It grants nothing (BR-DEV-010). */
        description: components["schemas"]["LText"] | null;
        firstName: string;
        /**
         * Format: uuid
         * @description Seed account ID
         */
        id: string;
        lastName: string;
      }[];
    };
    /**
     * @description Text in both UI languages. `en` may be null; the client then shows Finnish with a notice (§4.12).
     *     Responses always carry both, so one cached copy serves everyone (conventions §3).
     */
    LText: {
      en: string | null;
      fi: string;
    };
    /** @description A category as its managers see it; `Category` plus its version and whether it has entries. */
    ManagedCategory: {
      code: string;
      /** @enum {string} */
      entryType: "individual" | "kata" | "team";
      /** @enum {string} */
      gender: "men" | "women" | "both";
      /** @description True when the category has entries in any status; it cannot be deleted (BR-CMP-017). */
      hasEntries: boolean;
      id: components["schemas"]["Uuid"];
      maxAge: number | null;
      maxEntries: number | null;
      minAge: number | null;
      name: components["schemas"]["LText"];
      registeredCount: number;
      /** @description The category's version, for `If-Match` on updateCategory and deleteCategory. */
      version: string;
      weightClasses: string[];
    };
    /**
     * @description A competition as its managers see it (getManagedCompetition). Times are UTC; the UI shows
     *     Finnish time. The ETag header carries `version`.
     */
    ManagedCompetition: {
      area: components["schemas"]["Area"] | null;
      cancellationReason: components["schemas"]["NullableLText"];
      cancelledAt: components["schemas"]["Timestamp"] | null;
      /** @description In display order. */
      categories: components["schemas"]["ManagedCategory"][];
      changesAllowedUntil: components["schemas"]["Timestamp"] | null;
      city: string | null;
      completedAt: components["schemas"]["Timestamp"] | null;
      endsOn: components["schemas"]["Date"];
      entryFee: components["schemas"]["NullableLText"];
      entryRights: components["schemas"]["EntryRights"];
      extraFields: components["schemas"]["ExtraFieldDefinition"][];
      id: components["schemas"]["Uuid"];
      level: components["schemas"]["CompetitionLevel"];
      matchDurationMinutes: number | null;
      maxEntries: number | null;
      name: string;
      openCall: boolean;
      paymentInstructions: components["schemas"]["NullableLText"];
      previousEditionId: components["schemas"]["Uuid"] | null;
      publishedAt: components["schemas"]["Timestamp"] | null;
      refereeNeed: components["schemas"]["RefereeNeed"][];
      refereeReplyDays: number | null;
      refereeTarget: number | null;
      registrationClosesAt: components["schemas"]["Timestamp"] | null;
      registrationOpensAt: components["schemas"]["Timestamp"] | null;
      registrationState: components["schemas"]["RegistrationState"];
      /** @description Empty when the competition can be published. */
      setupChecklist: components["schemas"]["SetupChecklistItem"][];
      slug: string;
      startsOn: components["schemas"]["Date"];
      status: components["schemas"]["CompetitionStatus"];
      streetAddress: string | null;
      tatamiCount: number | null;
      venueName: string | null;
      version: string;
      video: {
        layout: components["schemas"]["VideoLayout"];
        streams: {
          tatamiNumber: number;
          /** Format: uri */
          url: string;
        }[];
      };
      /** @enum {string} */
      waitlistPromotion: "automatic" | "manual";
      weighIn: components["schemas"]["NullableLText"];
    };
    ManagedCompetitionList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["ManagedCompetitionSummary"][];
    };
    /** @description A competition in the caller's managed list; as in the calendar list, but any status. */
    ManagedCompetitionSummary: {
      area: components["schemas"]["Area"] | null;
      city: string | null;
      endsOn: components["schemas"]["Date"];
      id: components["schemas"]["Uuid"];
      level: components["schemas"]["CompetitionLevel"];
      /** @description Not translated (domain-model.md §4). */
      name: string;
      registrationClosesAt: components["schemas"]["Timestamp"] | null;
      registrationOpensAt: components["schemas"]["Timestamp"] | null;
      registrationState: components["schemas"]["RegistrationState"];
      /** @description The competition's address, `/kilpailut/<slug>` (BR-CMP-015). */
      slug: string;
      startsOn: components["schemas"]["Date"];
      status: components["schemas"]["CompetitionStatus"];
    };
    /** @description Values the frontend puts into the translated message. Codes, IDs, numbers and allowed values only; never personal data. */
    MessageParams: {
      [key: string]: string | number | boolean | unknown[] | null;
    };
    MyAccount: {
      /** Format: uuid */
      accountId: string;
      /**
       * @description `needs_date_of_birth`: the Person has no date of birth (migrated). Ask for it before
       *     anything else; other operations answer 409 `date_of_birth_required` until it is
       *     entered with `updatePerson`, and the person is treated as a minor (BR-ID-023).
       * @enum {string}
       */
      accountState: "active" | "needs_date_of_birth";
      person: components["schemas"]["PersonSummary"];
      /** @description The own Person's `ETag`, for `If-Match` on `updatePerson`. */
      personVersion: string;
      roles: string[];
    };
    /** @description A new competition (BR-CMP-008). The rest is set up later. */
    NewCompetition: {
      /** @description Copy this earlier competition (BR-CMP-012). */
      copyFromCompetitionId?: components["schemas"]["Uuid"];
      endsOn: components["schemas"]["Date"];
      /** @description Required for createCompetition; KV or left out for createKvCompetition. */
      level?: components["schemas"]["CompetitionLevel"];
      /** @description The name must contain 1 to 200 Unicode code points after trimming surrounding whitespace. */
      name: string;
      startsOn: components["schemas"]["Date"];
    };
    /** @description One individual entry (BR-REG-003). */
    NewEntry: {
      /**
       * @description The registrant accepted this item's eligibility warnings (BR-REG-007).
       * @default false
       */
      acceptWarnings: boolean;
      categoryId: components["schemas"]["Uuid"];
      /**
       * Format: uuid
       * @description One of the person's memberships that is not ended, or null for none (BR-REG-005).
       */
      clubId: string | null;
      /** Format: email */
      contactEmail: string;
      contactPhone?: string | null;
      extraValues?: components["schemas"]["ExtraValue"][];
      personId: components["schemas"]["Uuid"];
      weightClass: string;
    };
    NewEntryBatch: {
      entries: components["schemas"]["NewEntry"][];
    };
    NewStaffMember: {
      accountId: components["schemas"]["Uuid"];
      role: components["schemas"]["StaffRole"];
    };
    NullableLText: components["schemas"]["LText"] | null;
    /**
     * @description Envelope fields of every list response. A list schema is
     *     `allOf: [PageInfo, {properties: {items: {type: array, items: <Item>}}}]`.
     */
    PageInfo: {
      /** @description Cursor for the next page; null on the last page. */
      nextCursor: string | null;
    };
    PersonSummary: {
      firstName: string;
      /** Format: uuid */
      id: string;
      lastName: string;
    };
    /**
     * @description RFC 9457 Problem Details, sent as `application/problem+json`. `detail` is for developers and
     *     never shown to users; the frontend translates `code` and `params`. No field ever contains
     *     personal data, stack traces or internal paths (BR-API-002).
     */
    Problem: {
      code: components["schemas"]["ProblemCode"];
      detail?: string;
      /** @description Field-level problems, for `validation_failed`. */
      errors?: components["schemas"]["FieldIssue"][];
      params?: components["schemas"]["MessageParams"];
      status: number;
      title: string;
      /** @description Links the response to server logs, which hold IDs only. */
      traceId?: string;
      /**
       * Format: uri
       * @description `https://judokisa.fi/api/problems/<code with dashes>`
       */
      type: string;
    };
    /**
     * @description Stable machine-readable code. Shared codes are listed here; each feature spec adds its own
     *     (e.g. `registration_closed`). Clients must tolerate codes they do not know.
     * @example malformed_request
     * @example multiple_credentials
     * @example if_match_required
     * @example unauthenticated
     * @example forbidden
     * @example not_found
     * @example conflict
     * @example idempotency_key_reused
     * @example version_mismatch
     * @example payload_too_large
     * @example unsupported_media_type
     * @example validation_failed
     * @example unknown_field
     * @example rate_limited
     * @example internal_error
     * @example service_unavailable
     */
    ProblemCode: string;
    PublicCompetitorList: {
      categories: {
        categoryId: components["schemas"]["Uuid"];
        code: string;
        /** @enum {string} */
        entryType: "individual" | "kata" | "team";
        name: components["schemas"]["LText"];
        registeredCount: number;
        waitlistedCount: number;
        /** @description Only those with competitors. */
        weightClasses: {
          /** @description One item per registered entry. */
          competitors: {
            participants: {
              /** @description Year only. Public for everyone, minors included, as a working assumption (Q130). */
              birthYear: number | null;
              /** @description The club at registration. */
              club: components["schemas"]["ClubRef"] | null;
              firstName: string;
              /** @description The grade at registration. */
              grade: string | null;
              lastName: string;
              /** @description IOC code. */
              nationality: string;
            }[];
          }[];
          /** @description Null for kata and team. */
          weightClass: string | null;
        }[];
      }[];
      registeredCount: number;
      waitlistedCount: number;
    };
    RefereeNeed: {
      minCount: number;
      minLicenseLevel: string;
    };
    RegistrationOptions: components["schemas"]["PageInfo"] & {
      /** @description The competition's individual categories, in display order. */
      categories: components["schemas"]["Category"][];
      extraFields: components["schemas"]["ExtraFieldDefinition"][];
      /** @description The persons, the caller first, then by last and first name. */
      items: components["schemas"]["RegistrationPerson"][];
      registrationState: components["schemas"]["RegistrationState"];
      /** @description The clubs the caller represents, to ask for with `clubId`. */
      representedClubs: components["schemas"]["ClubRef"][];
    };
    RegistrationPerson: {
      /** @description Null when the date of birth is missing (BR-REG-006). */
      birthYear: number | null;
      /** @description Eligible categories first, each group in display order (BR-REG-008). */
      categories: {
        categoryId: components["schemas"]["Uuid"];
        /** @description Null when it can't be told without the date of birth. */
        eligible: boolean | null;
        warnings: components["schemas"]["EntryWarning"][];
        /** @description A new entry would go to the waiting list now (BR-REG-013). */
        wouldWaitlist: boolean;
      }[];
      /**
       * @description The clubs the entry may name (BR-REG-005): the person's memberships that are not ended,
       *     or only the caller's own clubs when `relationship` is `club_representative`.
       */
      clubs: components["schemas"]["ClubRef"][];
      /**
       * @description Pre-filled details the caller may see (BR-REG-011, authorization.md §8). The caller's
       *     own when the person's are hidden from them.
       */
      contact: components["schemas"]["ContactDetails"];
      /**
       * Format: uuid
       * @description The club when `clubs` has exactly one, otherwise null and the user chooses.
       */
      defaultClubId: string | null;
      /** @description The person's entries here that are not withdrawn or removed (BR-REG-010). */
      existingEntries: {
        categoryId: components["schemas"]["Uuid"];
        entryId: components["schemas"]["Uuid"];
        status: components["schemas"]["EntryStatus"];
        weightClass: string | null;
      }[];
      firstName: string;
      lastName: string;
      personId: components["schemas"]["Uuid"];
      /**
       * @description Set only when the date of birth is missing and the caller may enter it: the `If-Match`
       *     for `updatePerson` (BR-REG-006).
       */
      personVersion: string | null;
      /** Format: uuid */
      proposedCategoryId: string | null;
      /**
       * @description The saved default weight class (BR-REG-009); the client uses it when the chosen
       *     category has that label.
       */
      proposedWeightClass: string | null;
      /**
       * @description How the caller may register them; becomes `registeredBy.via`. The server decides it,
       *     the first that applies in this order (Q117).
       * @enum {string}
       */
      relationship:
        "self" | "guardian" | "trusted_helper" | "coach" | "club_representative" | "staff";
    };
    /**
     * @description Derived (features/competitions.md §3): `open` while registration is open and places are left,
     *     `full` while open with `max_entries` reached (new entries go to the waiting list),
     *     `not_open_yet` before `registrationOpensAt`, otherwise `closed`. Cancelled and completed
     *     competitions are `closed`.
     * @enum {string}
     */
    RegistrationState: "not_open_yet" | "open" | "full" | "closed";
    SessionAccess: {
      accessToken: string;
    };
    /**
     * @description A publish requirement that is not met (BR-CMP-020).
     * @enum {string}
     */
    SetupChecklistItem:
      | "venue_name"
      | "street_address"
      | "city"
      | "area"
      | "registration_opens_at"
      | "registration_closes_at"
      | "changes_allowed_until"
      | "tatami_count"
      | "categories"
      | "dates_in_order"
      | "categories_valid";
    StaffCandidate: {
      accountId: components["schemas"]["Uuid"];
      birthYear: number | null;
      clubName: string | null;
      name: string;
    };
    StaffCandidateList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["StaffCandidate"][];
    };
    StaffCandidateSearch: {
      q: string;
    };
    StaffList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["StaffMember"][];
    };
    /** @description One role of one account (BR-CMP-025). No contact details. */
    StaffMember: {
      accountId: components["schemas"]["Uuid"];
      id: components["schemas"]["Uuid"];
      isPrimaryContact: boolean;
      name: string;
      role: components["schemas"]["StaffRole"];
    };
    /** @enum {string} */
    StaffRole:
      "competition_manager" | "competition_responsible" | "judoshiai_operator" | "video_operator";
    /**
     * Format: date-time
     * @description RFC 3339 in UTC. The API never sends local times; clients show Finnish time.
     * @example 2026-12-01T21:59:00Z
     */
    Timestamp: string;
    /**
     * Format: uuid
     * @description Time-ordered UUID (UUIDv7, ADR-0003).
     */
    Uuid: string;
    /**
     * @description `grid` shows every stream; `single_with_selector` one large stream and a tatami selector (BR-CMP-027).
     * @enum {string}
     */
    VideoLayout: "grid" | "single_with_selector";
    VideoSettings: {
      /** @description Empty until info page blocks exist (BR-CMP-027). */
      blocks?: Record<string, never>[];
      layout: components["schemas"]["VideoLayout"];
      streams: {
        tatamiNumber: number;
        /** Format: uri */
        url: string;
      }[];
    };
    /** @description One tatami's stream (BR-CMP-026). */
    VideoStream: {
      /**
       * Format: uri
       * @description The player address, on www.youtube-nocookie.com or player.vimeo.com. Load it only after the
       *     viewer starts the video (BR-PRV-013).
       */
      embedUrl: string;
      /** @enum {string} */
      provider: "youtube" | "vimeo";
      tatamiNumber: number;
    };
    /** @description A non-blocking issue returned with a successful response (conventions §6, BR-API-003). */
    Warning: {
      /** @description Defined by the feature spec, e.g. `age_ineligible`. Clients must tolerate unknown codes. */
      code: string;
      params?: components["schemas"]["MessageParams"];
      pointer?: string;
    };
  };
  responses: {
    /** @description Malformed request, missing If-Match or more than one credential. */
    BadRequest: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description This former public slug redirects to the competition's current address (BR-CMP-015). */
    CompetitionRedirect: {
      headers: {
        Location: string;
        [name: string]: unknown;
      };
      content?: never;
    };
    /** @description Conflicts with the current state, or an idempotency key was reused with a different body. */
    Conflict: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description The caller may see the resource but not do this action. */
    Forbidden: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description Server error. Carries a `traceId`, never internals. */
    InternalError: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description The resource does not exist or the caller may not see it; the two are indistinguishable. */
    NotFound: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description Request body over 1 MB. */
    PayloadTooLarge: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description `If-Match` does not match. The body carries the problem; the `ETag` header carries the current version. */
    PreconditionFailed: {
      headers: {
        ETag: components["headers"]["ETag"];
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description Temporarily unavailable. */
    ServiceUnavailable: {
      headers: {
        "Retry-After": components["headers"]["RetryAfter"];
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description Rate limit exceeded (operations.md §10). */
    TooManyRequests: {
      headers: {
        "Retry-After": components["headers"]["RetryAfter"];
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description No valid credential where one is needed. */
    Unauthorized: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description Validation failed or the request has unknown fields. */
    UnprocessableContent: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description Request body is not `application/json`. */
    UnsupportedMediaType: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
  };
  parameters: {
    CategoryId: components["schemas"]["Uuid"];
    /** @description The competition's ID. Management operations take the ID only, never the slug. */
    CompetitionId: components["schemas"]["Uuid"];
    /** @description The competition's ID or its slug (features/competitions.md §4). */
    CompetitionKey: string;
    /** @description Opaque cursor from a previous page's `nextCursor`. Expires after 24 hours. */
    Cursor: string;
    /**
     * @description Validate and report warnings and the outcome without saving anything (conventions §6).
     *     A dry-run result is not a promise; warnings are evaluated again on the real request.
     */
    DryRun: boolean;
    /**
     * @description Client-generated UUID. A repeat with the same key and body within 24 hours returns the original
     *     response; the same key with a different body gets 409 (conventions §7, BR-API-005).
     *     Each operation states whether it is required.
     */
    IdempotencyKey: components["schemas"]["Uuid"];
    /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
    IfMatch: string;
    /** @description Maximum items per page (conventions §8). */
    Limit: number;
    /** @description A staff row's ID. */
    StaffId: components["schemas"]["Uuid"];
  };
  requestBodies: never;
  headers: {
    /** @description Set after production on operations of a version being replaced (RFC 9745). */
    Deprecation: string;
    /** @description Version of the returned resource; send it back in `If-Match` when changing it. */
    ETag: string;
    /** @description Address of the created resource or job. */
    Location: string;
    /** @description Requests allowed in the current window. */
    RateLimitLimit: number;
    /** @description Requests left in the current window. */
    RateLimitRemaining: number;
    /** @description Seconds until the window resets. */
    RateLimitReset: number;
    /** @description Seconds to wait before retrying. */
    RetryAfter: number;
    /** @description When a deprecated version stops working (RFC 8594); at least 12 months after the next version is published (Q54). */
    Sunset: string;
  };
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  createAccount: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["FirstTimeProfile"];
      };
    };
    responses: {
      /** @description Account created. Sets the HttpOnly session cookie. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["SessionAccess"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      422: components["responses"]["UnprocessableContent"];
    };
  };
  signInLocalPersona: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** Format: uuid */
          accountId: string;
        };
      };
    };
    responses: {
      /** @description Local development only. Sets the HttpOnly session cookie. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["SessionAccess"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
    };
  };
  signInLocalEmail: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          /** Format: email */
          email: string;
        };
      };
    };
    responses: {
      /** @description Signed in, or a new identity that needs its first-time profile. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["LocalEmailSignIn"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      422: components["responses"]["UnprocessableContent"];
    };
  };
  getLocalKeys: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Local development only. LocalKeys */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["LocalKeys"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
    };
  };
  listLocalPersonas: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Local development only. LocalPersonas */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["LocalPersonas"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
    };
  };
  refreshSession: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Renewed access token */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["SessionAccess"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
    };
  };
  signOut: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Signed out. Clears the session cookie, also when the cookie is missing, expired or invalid. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["BadRequest"];
      /** @description Invalid bearer or app-key credentials. The session cookie never causes this. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/problem+json": components["schemas"]["Problem"];
        };
      };
    };
  };
  deleteCategory: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        categoryId: components["parameters"]["CategoryId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  updateCategory: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        categoryId: components["parameters"]["CategoryId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["CategoryPatch"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCategory"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listClubs: {
    parameters: {
      query?: {
        /** @description ISO 3166-1 alpha-2 country code. */
        country?: string;
        /** @description Opaque cursor from a previous page's `nextCursor`. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Also list clubs the federation has not approved yet. */
        includePending?: boolean;
        /** @description Maximum items per page (conventions §8). */
        limit?: components["parameters"]["Limit"];
        /** @description Text to find in the display name, ignoring case and accents (not personal data, conventions §8). */
        q?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The clubs. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ClubList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  setPrimaryContact: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description A staff row's ID. */
        staffId: components["parameters"]["StaffId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Set. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["StaffList"];
        };
      };
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  removeCompetitionStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description A staff row's ID. */
        staffId: components["parameters"]["StaffId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listCompetitions: {
    parameters: {
      query?: {
        area?: components["schemas"]["Area"];
        /** @description Opaque cursor from a previous page's `nextCursor`. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        level?: components["schemas"]["CompetitionLevel"];
        /** @description Maximum items per page (conventions §8). */
        limit?: components["parameters"]["Limit"];
        /** @description A month, YYYY-MM. */
        month?: string;
        /** @description Text to find in the name or the city (not personal data, conventions §8). */
        q?: string;
        when?: "upcoming" | "past";
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The competitions. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["CompetitionList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  createCompetition: {
    parameters: {
      query?: never;
      header?: {
        /**
         * @description Client-generated UUID. A repeat with the same key and body within 24 hours returns the original
         *     response; the same key with a different body gets 409 (conventions §7, BR-API-005).
         *     Each operation states whether it is required.
         */
        "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["NewCompetition"];
      };
    };
    responses: {
      /** @description Created. */
      201: {
        headers: {
          ETag: components["headers"]["ETag"];
          Location: components["headers"]["Location"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      409: components["responses"]["Conflict"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  cancelCompetition: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["CancelCompetition"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  reorderCategories: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["CategoryOrder"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  completeCompetition: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listCompetitionEntries: {
    parameters: {
      query?: {
        /** @description ID of a category of the competition. */
        category?: components["schemas"]["Uuid"];
        /** @description Club ID. Entries for the club, or with a participant from it at registration. */
        club?: components["schemas"]["Uuid"];
        /** @description Opaque cursor from a previous page's `nextCursor`. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        flag?: components["schemas"]["EntryFlag"];
        /** @description Maximum items per page (conventions §8). */
        limit?: components["parameters"]["Limit"];
        status?: components["schemas"]["EntryStatus"];
      };
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description One page of entries. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["CompetitionEntryList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  createEntries: {
    parameters: {
      query?: {
        /**
         * @description Validate and report warnings and the outcome without saving anything (conventions §6).
         *     A dry-run result is not a promise; warnings are evaluated again on the real request.
         */
        dryRun?: components["parameters"]["DryRun"];
      };
      header: {
        /**
         * @description Client-generated UUID. A repeat with the same key and body within 24 hours returns the
         *     original response (BR-API-005), failed items included: use a new key to try those again.
         */
        "Idempotency-Key": components["schemas"]["Uuid"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["NewEntryBatch"];
      };
    };
    responses: {
      /** @description One result per item, in request order. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EntryBatchResult"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      413: components["responses"]["PayloadTooLarge"];
      415: components["responses"]["UnsupportedMediaType"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  replaceExtraFields: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["ExtraFieldList"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  updateCompetitionLogistics: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["CompetitionLogisticsPatch"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  publishCompetition: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getRegistrationOptions: {
    parameters: {
      query?: {
        clubId?: components["schemas"]["Uuid"];
        /** @description Opaque cursor from a previous page's `nextCursor`. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Maximum items per page (conventions §8). */
        limit?: components["parameters"]["Limit"];
        personId?: components["schemas"]["Uuid"];
      };
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The options. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["RegistrationOptions"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  updateCompetitionSettings: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["CompetitionSettingsPatch"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listCompetitionStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The staff. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["StaffList"];
        };
      };
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  addCompetitionStaff: {
    parameters: {
      query?: never;
      header?: {
        /**
         * @description Client-generated UUID. A repeat with the same key and body within 24 hours returns the original
         *     response; the same key with a different body gets 409 (conventions §7, BR-API-005).
         *     Each operation states whether it is required.
         */
        "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
      };
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["NewStaffMember"];
      };
    };
    responses: {
      /** @description Created. */
      201: {
        headers: {
          Location: components["headers"]["Location"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["StaffMember"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  searchStaffCandidates: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["StaffCandidateSearch"];
      };
    };
    responses: {
      /** @description Matching accounts. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["StaffCandidateList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getCompetition: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID or its slug (features/competitions.md §4). */
        competitionKey: components["parameters"]["CompetitionKey"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The competition. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["CompetitionOverview"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listCompetitionCategories: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID or its slug (features/competitions.md §4). */
        competitionKey: components["parameters"]["CompetitionKey"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The categories. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["CategoryList"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  createCategory: {
    parameters: {
      query?: never;
      header: {
        /** @description A client-generated UUID. A retry of the same request returns the original category and response headers for 24 hours. */
        "Idempotency-Key": components["schemas"]["Uuid"];
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID or its slug (features/competitions.md §4). */
        competitionKey: components["parameters"]["CompetitionKey"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["CategoryInput"];
      };
    };
    responses: {
      /** @description Created; the ETag is the competition's new version. */
      201: {
        headers: {
          ETag: components["headers"]["ETag"];
          Location: components["headers"]["Location"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCategory"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listPublicCompetitors: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID or its slug (features/competitions.md §4). */
        competitionKey: components["parameters"]["CompetitionKey"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The competitors. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["PublicCompetitorList"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getCompetitionVideo: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID or its slug (features/competitions.md §4). */
        competitionKey: components["parameters"]["CompetitionKey"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The video page. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["CompetitionVideo"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  updateCompetitionVideo: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID or its slug (features/competitions.md §4). */
        competitionKey: components["parameters"]["CompetitionKey"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["VideoSettings"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  createKvCompetition: {
    parameters: {
      query?: never;
      header?: {
        /**
         * @description Client-generated UUID. A repeat with the same key and body within 24 hours returns the original
         *     response; the same key with a different body gets 409 (conventions §7, BR-API-005).
         *     Each operation states whether it is required.
         */
        "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["NewCompetition"];
      };
    };
    responses: {
      /** @description Created. */
      201: {
        headers: {
          ETag: components["headers"]["ETag"];
          Location: components["headers"]["Location"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      409: components["responses"]["Conflict"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getEntry: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        entryId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The entry. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Entry"];
        };
      };
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  updateEntry: {
    parameters: {
      query?: {
        /**
         * @description Validate and report warnings and the outcome without saving anything (conventions §6).
         *     A dry-run result is not a promise; warnings are evaluated again on the real request.
         */
        dryRun?: components["parameters"]["DryRun"];
      };
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        entryId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EntryPatch"];
      };
    };
    responses: {
      /** @description Saved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Entry"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      413: components["responses"]["PayloadTooLarge"];
      415: components["responses"]["UnsupportedMediaType"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  promoteEntry: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        entryId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Promoted. The entry is now registered. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Entry"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  withdrawEntry: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        entryId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Withdrawn. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Entry"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listManagedCompetitions: {
    parameters: {
      query?: {
        area?: components["schemas"]["Area"];
        /** @description Opaque cursor from a previous page's `nextCursor`. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        level?: components["schemas"]["CompetitionLevel"];
        /** @description Maximum items per page (conventions §8). */
        limit?: components["parameters"]["Limit"];
        /** @description A month, YYYY-MM. */
        month?: string;
        /** @description Text to find in the name or the city (not personal data, conventions §8). */
        q?: string;
        /** @description `me`: only competitions on whose staff the caller holds a role. */
        staff?: "me";
        status?: components["schemas"]["CompetitionStatus"];
        when?: "upcoming" | "past";
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The competitions the caller manages. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetitionList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getManagedCompetition: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID. Management operations take the ID only, never the slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The competition. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ManagedCompetition"];
        };
      };
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getMyAccount: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Own account and Person */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["MyAccount"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
    };
  };
  listMyEntries: {
    parameters: {
      query?: {
        /** @description Opaque cursor from a previous page's `nextCursor`. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Maximum items per page (conventions §8). */
        limit?: components["parameters"]["Limit"];
        when?: "upcoming" | "past";
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The caller's entries. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EntryList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  signOutEverywhere: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Signed out. Clears the session cookie. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
    };
  };
  updatePerson: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          dateOfBirth: components["schemas"]["Date"];
        };
      };
    };
    responses: {
      /** @description Saved. */
      204: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      412: components["responses"]["PreconditionFailed"];
      422: components["responses"]["UnprocessableContent"];
    };
  };
}
