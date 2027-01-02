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
     * @description Sign-up with a first-time profile or a claim invitation token
     *     (features/identity-accounts.md BR-ID-010, BR-ID-011, BR-ID-019). The credential is the
     *     access token of a new identity, which has no account yet. Creates an active account, sets
     *     the HttpOnly session cookie and returns an access token. 409 `account_exists` when the
     *     identity already has an account. A body with fields of both kinds gets 422 `unknown_field`.
     *
     *     **Profile:** creates the Person too. Under 13 on the day by the exact date of birth, in
     *     Finnish time, the answer is 422 `under_13_needs_guardian`: nothing is stored and the
     *     identity-service user is deleted (BR-ID-012). Identity claims (BR-ID-013) are not made yet.
     *
     *     **Token:** links the new account to the invited Person, at any age, with no matching and no
     *     approval. The verified email of the identity may differ from the invited address. The
     *     invitation then can't be used again: of two simultaneous requests one gets 409. Nothing is
     *     created, and the identity is kept so that the user can try another link, on:
     *     404 `not_found` (no invitation has this token, or a newer message replaced it), 409
     *     `invitation_expired`, `invitation_used` or `invitation_revoked` as in
     *     `previewClaimInvitation`, 409 `person_has_account` (the invited Person got an account in
     *     another way), and 409 `email_in_use` (another account has the identity's email).
     *     No answer names the invited Person. Audited as `claim_invitation_accepted`.
     */
    post: operations["createAccount"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/accounts/{accountId}/blacklist": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Blacklist an account
     * @description For Administrators. As `deactivateAccount`, with the same refusals, and blocks a new sign-up
     *     with the account's email (BR-ID-028). Needs a reason (BR-ADM-013), which only Administrators
     *     see. Replaces a deactivation. For a blacklisted account, another reason replaces the earlier
     *     one and the time.
     */
    post: operations["blacklistAccount"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/accounts/{accountId}/deactivate": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Deactivate an account
     * @description For Administrators. Blocks sign-in and ends the account's sessions; its next request gets 401
     *     (BR-ID-029). The account keeps its roles (BR-ADM-013). Replaces a blacklisting. 409
     *     `own_account` for the caller's own account (BR-ADM-011). 409 `last_administrator` as in
     *     `removeFederationRole`.
     */
    post: operations["deactivateAccount"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/accounts/{accountId}/federation-roles": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Give an account a federation role
     * @description For Administrators (BR-ADM-008). Works from the account's next request. A role already held
     *     changes nothing. There is no age limit (BR-ADM-009). 409 `account_not_active` when the account
     *     is deactivated or blacklisted.
     */
    post: operations["grantFederationRole"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/accounts/{accountId}/federation-roles/{role}/remove": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
        /** @description The role to remove. An unknown role gets 404. */
        role: components["schemas"]["FederationRole"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Remove a federation role from an account
     * @description For Administrators (BR-ADM-008). Ends at the account's next request. A role that isn't held
     *     changes nothing. Also for an account that is shut out. 409 `own_administrator_role` for the
     *     caller's own Administrator role (BR-ADM-011). 409 `last_administrator` when no active
     *     Administrator would be left, also when two act on each other at the same moment (BR-ADM-010).
     */
    post: operations["removeFederationRole"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/accounts/{accountId}/reactivate": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Let an account sign in again
     * @description For Administrators. Ends a deactivation or a blacklisting and clears its reason. The account has
     *     the roles it had (BR-ADM-013). Ended sessions stay ended. An active account isn't changed.
     */
    post: operations["reactivateAccount"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/admin/guardian-requests": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * List open guardian requests the caller can decide as an Administrator
     * @description Defaults to pending, unexpired guardian requests that nobody in the family can approve now
     *     (BR-ADM-021). Select the family group to see the other requests the caller may decide as an
     *     Administrator, with the current family approvers' names instead of the reason (BR-ADM-029).
     *     Each group is separately ordered by effective expiry and then ID, 50 to a page. Returns
     *     no contact details and writes no read audit entry (BR-ADM-022).
     */
    get: operations["listAdminGuardianRequests"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/admin/tasks": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Count tasks waiting for the caller
     * @description The number of tasks of each kind that the Administrator may decide now
     *     (features/admin-tasks.md BR-ADM-019). Kinds with no tasks are omitted.
     */
    get: operations["getAdminTasks"];
    put?: never;
    post?: never;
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
     * @description Mock sign-in only (local and, until slice 0c, staging): "Sign in with another email" (developer-experience.md §5.4).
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
  "/claim-invitations/{invitationId}/revoke": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The invitation's ID. */
        invitationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Revoke an own-login invitation
     * @description The link stops working and the address is erased. For every active guardian of the invited
     *     person, whoever invited, and an Administrator. Others get 404, as for an unknown ID. 409
     *     `invitation_not_pending` when it has been used, has expired or was already revoked. It takes no
     *     `If-Match`: an invitation has nothing to edit.
     */
    post: operations["revokeClaimInvitation"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/claim-invitations/preview": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * What an own-login invitation is for
     * @description For the landing page of the link (features/identity-accounts.md §5). Needs no sign-in, changes
     *     nothing and doesn't use the invitation. The token comes in the body, never in the address
     *     (conventions §9). It is a secret: never logged, and no answer repeats it.
     *
     *     404 `not_found` for a string that is no invitation's token, also when a newer message replaced it
     *     or the row was deleted 90 days after it ended. For an invitation that has ended:
     *
     *     - 409 `invitation_used`: an account was created with it
     *     - 409 `invitation_revoked`: it was revoked or replaced by a newer invitation, or the guardian
     *       who invited can no longer act for the person, for example because the person turned 18
     *     - 409 `invitation_expired`: 14 days have passed since the message was sent
     *
     *     The first that fits, in this order. None of them names anybody.
     */
    post: operations["previewClaimInvitation"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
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
     * @description The clubs that the federation has approved, in Finnish alphabetical order of their names. With
     *     `includePending=true` also clubs that wait for approval; `status` tells them apart. No people
     *     are listed. The answer is the same for every caller.
     *
     *     The list is paged: ask for the next page with `cursor` and the same filters. The example is
     *     shortened.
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
     * @description The public competitions: published, completed, and those cancelled after they were published.
     *     Drafts are never listed. The answer is the same for every caller.
     *
     *     `when=upcoming` (the default) lists the competitions that end today or later in Finnish time,
     *     sorted by start date, then name. `when=past` lists the others, newest first. A cancelled
     *     competition stays in its list with the status `cancelled`.
     *
     *     Filters combine with AND. The list is paged: ask for the next page with `cursor` and the same
     *     filters. The example is shortened.
     */
    get: operations["listCompetitions"];
    put?: never;
    /**
     * Create a competition
     * @description Creates a draft (BR-CMP-006) of any level but KV; KV gets 422 `kv_needs_kv_operation` and is
     *     created with `createKvCompetition`. Needs name, level, `startsOn` and `endsOn`; everything else
     *     can be filled in later (BR-CMP-008). Gets the default categories unless copied or its level is
     *     Kata or Team (BR-CMP-010), and the standard draft info pages (BR-CMP-011, Q103). The slug is
     *     made from the name (BR-CMP-015). The creator is assigned as a Competition Manager in the
     *     draft creation transaction (BR-CMP-006). `copyFromCompetitionId` copies the previous edition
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
  "/competitions/{competitionId}/club-medals": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The medal table of a competition, by club
     * @description First, second and third places of the published results counted for each club, including both of
     *     two shared third places. Clubs are in the order of gold, silver, bronze and then name, and equal
     *     clubs share a `rank`.
     *
     *     A competition without published results gets 404. The answer is the same for every caller. The
     *     example is shortened.
     */
    get: operations["getClubMedals"];
    put?: never;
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
     *     A caller who gets the entries only as an Administrator is recorded about the competition, once
     *     for the whole list and at most once an hour (`person_list_viewed`, BR-ADM-018).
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
     *
     *     Each person whom the caller may register only as an Administrator is recorded as in
     *     `getEntry`, when the entry is made and in a dry run.
     */
    post: operations["createEntries"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/entry-moves": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Move several entries to one weight class
     * @description A Competition Manager or Competition Responsible of the competition or an Administrator
     *     moves 1–100 individual entries to one category and weight class of the same competition, also after registration has
     *     closed (BR-REG-115). Every entry is moved or none. Registered and waitlisted entries keep
     *     their status, and a waitlisted one its place in the queue. An entry that is already in the
     *     class is `unchanged`: no message and no audit entry. Afterwards free places are filled from
     *     the waiting list (BR-REG-015), so a moved waitlisted entry may be `registered` in the answer.
     *
     *     The whole move is refused, in this order, with the entries named in `errors`, at
     *     `/entries/{index}/id` unless told otherwise:
     *     - 422 `validation_failed`: `duplicate` (sent twice), `not_in_competition` (an entry of
     *       another competition or one that doesn't exist) or `not_individual` (kata, team).
     *     - 412 `version_mismatch`, at `/entries/{index}/version`: the entry has changed, also when it
     *       is already in the class. Read the entries again. There is no `ETag` header.
     *     - 409 `competition_ended`, and 409 `invalid_status_change` for a withdrawn or removed entry.
     *     - 422 `validation_failed` at `/categoryId` with `not_in_competition` (also a kata or team
     *       category), or at `/weightClass` with `not_in_category`.
     *     - 409 `already_entered` (BR-REG-117), with the params `entryId` and `otherEntryId`. Of two
     *       selected entries of one person only the later one is named. Leave out the named entries.
     *     - 422 `eligibility_warning` without `acceptWarnings`: each issue has the code and params of
     *       an EntryWarning, and `entryId`.
     *     - 409 `category_full` at `/overCapacity` without `overCapacity` (BR-REG-118), with the
     *       params `freePlaces` and `entries`, how many need a place.
     *
     *     A Competition Responsible may not go over capacity: with `overCapacity` the move is refused
     *     with 403 (BR-REG-107), whether the entries fit or not.
     *
     *     With `dryRun=true` nothing is saved and nobody is told. The last three are then not refused
     *     but reported, whatever `acceptWarnings` and `overCapacity` say: see `EntryMoveItem`. The
     *     rest is refused as in a real move. Promotion from the waiting list is not predicted.
     */
    post: operations["moveEntries"];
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
        /** @description The competition's ID, not its slug. */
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
  "/competitions/{competitionId}/judoshiai-export-state": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    /**
     * Last download of the JudoShiai file and whether it is out of date
     * @description Out of date means that the file generated now would differ from the last one downloaded,
     *     whatever the reason (BR-REG-120). Before the first download `lastDownload` is null and
     *     `outOfDate` false.
     */
    get: operations["getJudoShiaiExportState"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/judoshiai-exports": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Download the JudoShiai import file
     * @description The file for JudoShiai's text import and a record of this download (BR-REG-114,
     *     BR-REG-120). It holds the registered entries of individual categories, in the order they
     *     were made, and personal data: it is not stored on the server.
     *
     *     UTF-8 without BOM, comma-separated, CRLF line ends and a header line. Columns: last name,
     *     first name, year of birth, grade (`6.kyu`, `1.dan`), club, country (three letters),
     *     category (JudoShiai's class name without a space, `T18-57`; the code alone for an open
     *     class), weight class (not to be imported as weight), ID (the entry ID as 26 symbols of
     *     Crockford base32, alphabet 0-9 A-Z without I, L, O and U) and sex (`M`, `F` or empty). A
     *     value with a comma is quoted. Values hold no quote characters, semicolons or line breaks, and typed
     *     text does not start with `=`, `+`, `-` or `@`.
     */
    post: operations["exportJudoShiaiFile"];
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
     *     also as a Club Representative, a Competition Manager or Competition Responsible of this
     *     competition or an Administrator. `personId` and `clubId` together get 422; a person or club the caller does
     *     not cover gets 404. Only individual categories are offered.
     *     Also answered while registration is not open (`registrationState`), because changing an
     *     entry needs the same choices after it closes; `createEntries` enforces the window. A draft
     *     or unknown competition gets 404. Contact details follow
     *     authorization.md §8: a caller who may not see a minor's gets their own instead, whether or
     *     not the minor's exist (Q121). With `personId`, an Administrator who isn't the person or their
     *     guardian is recorded (`person_viewed`, BR-ADM-004). With `clubId`, an Administrator is recorded
     *     about the club, once for the whole list and at most once an hour (`person_list_viewed`,
     *     BR-ADM-018), also a representative of the club when a minor's contact details are given.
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
  "/competitions/{competitionId}/results": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The results of a competition, every class with its competitors and placements
     * @description Every class of a competition's published results, with everyone in it and all placements. Classes
     *     are in the order of the competition's categories and weight classes; classes that match none are
     *     last. Shared places have the same `position`, and a class that isn't finished usually has no
     *     placements. Matches are in `getClassResults`.
     *
     *     Everything is in one answer, without paging. A competition that is not published or completed, or
     *     has no published results, gets 404. The answer is the same for every caller. The example is
     *     shortened.
     */
    get: operations["listCompetitionResults"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/results-uploads": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    /**
     * Published results of the competition, newest first, and whether the caller may upload
     * @description For the JudoShiai Operator, Competition Manager and Competition Responsible of the
     *     competition, and Administrators (BR-RES-015). Each different content is listed once, at the
     *     time it was last published. Refused and only checked files aren't listed. The kept files
     *     can't be downloaded.
     */
    get: operations["listResultsUploads"];
    put?: never;
    /**
     * Check or publish the competition's results from files
     * @description A Competition Manager or JudoShiai Operator of the competition until it is completed or
     *     cancelled, and Administrators (BR-RES-015). `dryRun=true` checks the files and keeps nothing. Without it the
     *     results replace everything the competition shows (BR-RES-023) and the files are kept
     *     (BR-RES-026). Send the `version` of the check as `If-Match`, so that nobody else's results
     *     are replaced unseen.
     *
     *     Refused, in this order, with nothing changed:
     *     - 400 `if_match_required` when publishing without `If-Match`.
     *     - 409 `results_not_open` before the first day of the competition, and for a draft or
     *       cancelled one (BR-RES-016).
     *     - 400 `malformed_request` and 415 `unsupported_media_type`: not a multipart form.
     *     - 422 `validation_failed` at `/files/{index}` with `unknown_file` or `duplicate`, at
     *       `/acceptedWarnings/{index}` with `invalid_value`, or for the form with `too_many_parts`;
     *       422 `unknown_field`. File names are never repeated in an answer.
     *     - 422 `results_files_refused` (BR-RES-017). Each issue has the params `file` (a file name or
     *       null) and `item` (which competitor, class, result or match of the file, from 1, or null),
     *       and one of the codes `files_too_large` (over 5 MB in all), `file_missing`, `invalid_json`,
     *       `unexpected_form`, `unknown_class` (a match or placement of a class that is in no file)
     *       and `wrong_date` (not of the competition's dates).
     *     - 412 `version_mismatch` when publishing: other results are shown than `If-Match` names.
     *       Check the files again. The `ETag` is the version shown now.
     *     - 422 `warnings_not_accepted` when publishing (BR-RES-018): an issue at `/acceptedWarnings`
     *       with the code of each warning that was not accepted.
     *     - 403 also when the competition was completed while the request was running.
     *
     *     Files with the results that are already shown change nothing, whatever `If-Match` says: the
     *     answer is 200 `unchanged` (BR-RES-025). After a lost connection, read the uploads to see what
     *     is shown.
     */
    post: operations["uploadResults"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitions/{competitionId}/results/{classKey}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The results of one class, with its matches and their structure
     * @description One class of a competition's published results: its competitors, placements, matches in number
     *     order, and how the matches hang together (knockout, pools or best of three). The federation may
     *     limit some age groups to placements: `matches` is then empty and the structure is `unknown`.
     *
     *     Don't publish the answer where search engines can index it. Web pages of other sites can't read
     *     it. A competition without published results, and an unknown class, get 404. The answer is the
     *     same for every caller.
     */
    get: operations["getClassResults"];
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
     * @description The basic facts of one competition, and the tabs that its page on the site has. A competition
     *     that is not public, such as a draft, gets the same 404 as an unknown one. The answer is the same
     *     for every caller.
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
     * @description The categories of a public competition in display order, each with its weight classes, number of
     *     registered entries and capacity. All of them are on one page, so `nextCursor` is null. The
     *     answer is the same for every caller. The example is shortened.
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
     * @description Who is registered to a public competition, by category and weight class: name, club,
     *     nationality, grade and year of birth. A person's full date of birth and contact details are never
     *     included. `publicPageId` is there only in an individual category, for a person who has a public
     *     page; use it with `getCompetitorPage`. Entries on the waiting list are counted but not named.
     *
     *     Everything is in one answer, without paging. A cancelled competition gets 404. The answer is the
     *     same for every caller. The example is shortened.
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
     * @description The video page of a public competition: its layout and one stream for each tatami (mat) that has
     *     one, in tatami order. Each stream has the address of its player (YouTube without cookies, or
     *     Vimeo with do-not-track). Load a player only after the viewer starts the video.
     *
     *     A cancelled competition has no video page and gets 404. The answer is the same for every caller.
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
  "/competitions/search": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Find public competitions for Haku
     * @description Public competitions (BR-CMP-001) whose name or city contains `q`, ignoring case and
     *     accents, in the order of `listCompetitions`; at most 50 upcoming and 50 past. In place of
     *     `listCompetitions` so that what is typed in Haku is in no address (BR-REC-011).
     */
    post: operations["searchCompetitions"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitors/{personId}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * A competitor's public page
     * @description A competitor's name, clubs, picture and results over the years: placements and wins. Losses,
     *     matches and the date of birth are never included.
     *
     *     Only a person who has competed has a page. A hidden page, a removed person and an unknown ID all
     *     get the same 404. The answer is the same for every caller. The example is shortened: `summary`
     *     counts more competitions than `history` shows here.
     */
    get: operations["getCompetitorPage"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/competitors/search": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Find competitors
     * @description Finds people who have a public page by name. Every word of `q` must start a part of the first or
     *     last name; case and accents don't matter, and a hyphen separates words. The words need at least
     *     3 characters together. At most 20 people are returned, ordered by last and then first name, and
     *     `hasMore` says whether there were more.
     *
     *     The text is sent in the body, so that names don't end up in addresses. Searches have a lower
     *     limit of their own than other requests.
     */
    post: operations["searchCompetitors"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/delegations/{delegationId}/approve": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The ID of the link or the request. */
        delegationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Approve a guardian request
     * @description The requester becomes an active guardian until the child's 18th birthday (BR-ID-033). For the
     *     athlete if 13 or older, an active guardian of the child, and an Administrator with no
     *     family involvement (BR-ADM-025). The first of these that fits the caller is recorded as the
     *     verification method: `athlete_approval`, `existing_guardian_invite`, `administrator`.
     *
     *     Approval in the Administrator role requires `check`, and `checkNote` when it is `other`
     *     (BR-ADM-023). Approval as the athlete or an existing guardian refuses both fields.
     *     A missing, invalid or refused value answers 422. The values go only to the audit entry
     *     and are included in the child's Administrator change history (BR-ADM-028).
     *
     *     Only for a pending request. 404 for a caller who has nothing to do with it, as for an unknown
     *     ID. 403 `forbidden` for one who has but may not decide it: the requester, whatever their other
     *     roles (BR-AUTH-012), an athlete under 13, and an Administrator with past guardianship or an
     *     open guardian request who cannot decide as a guardian. 409 `request_not_pending` when it was
     *     already decided or cancelled. 409 `request_expired` when it is older than 30 days or the child
     *     has turned 18, also when no job has ended it yet. A stale `If-Match` gets 412 before either 409.
     */
    post: operations["approveDelegationRequest"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/delegations/{delegationId}/reject": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The ID of the link or the request. */
        delegationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Reject a guardian request
     * @description Ends the request with the reason `rejected`. For the same callers as `approveDelegationRequest`.
     *     The requester learns that it was rejected, not by whom. They may ask again.
     *
     *     Only for a pending request. 404 for a caller who has nothing to do with it, as for an unknown
     *     ID. 403 `forbidden` for one who has but may not decide it: the requester, whatever their other
     *     roles (BR-AUTH-012), an athlete under 13, and an Administrator with past guardianship or an
     *     open guardian request who cannot decide as a guardian (BR-ADM-025). 409 `request_not_pending`
     *     when it was already decided or cancelled. 409 `request_expired` when it is older than 30 days
     *     or the child has turned 18, also when no job has ended it yet. A stale `If-Match` gets 412
     *     before either 409.
     */
    post: operations["rejectDelegationRequest"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/delegations/{delegationId}/revoke": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The ID of the link or the request. */
        delegationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * End a guardian link, step down, or cancel a request
     * @description Ends the link or the request at once: the next request is decided without it. The caller's
     *     place decides what it means (BR-ID-039, BR-ID-040):
     *
     *     - the guardian themselves steps down: `stepped_down`
     *     - the requester cancels their own pending request: `stepped_down`
     *     - an Administrator with no family involvement removes an active guardian: `revoked`
     *
     *     The status becomes `revoked` in each case. 403 `forbidden` for other callers who can see an
     *     active link, including the athlete under 18 and an Administrator who is or has been a guardian
     *     of the child or has an open request to be one (BR-ADM-025). For a pending request, an
     *     Administrator who may reject it and is acting on a request for another person gets 409
     *     `request_pending` (use `rejectDelegationRequest`); other callers who can see it get 403.
     *     A coach or trusted helper link can't be ended here yet: 403. Everyone else gets 404, as for
     *     an unknown ID.
     *     409 `delegation_ended` when it has already ended, also by age or time. A stale `If-Match` gets
     *     412 before either 409.
     *
     *     The answer shows nothing about the persons, because the requester may not know them.
     */
    post: operations["revokeDelegation"];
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
     *
     *     A caller who gets some of this only as an Administrator is recorded about each participant,
     *     except themselves and their children (`person_viewed`, BR-ADM-018), at most once an hour as in
     *     `getPerson`. If a needed entry can't be written, no details are returned.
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
     *     its Competition Managers, Competition Responsibles and Administrators may still correct
     *     details, but nobody changes the status (BR-REG-020). They are not bound by the deadlines (BR-REG-103). A request with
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
     *     it, such as a Competition Responsible, gets 403; one who may not see it gets 404. An
     *     Administrator's opening of the entry is recorded as in `getEntry`, also in a dry run.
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
     * @description A Competition Manager or Competition Responsible of the entry's competition or an
     *     Administrator registers a waitlisted entry, in any order, while both the competition and the category have a free place
     *     (BR-REG-104). Otherwise 409 `no_free_place`; registering over capacity is not offered yet.
     *     While the competition promotes automatically and changes are open, 409
     *     `automatic_promotion`: the list's order decides (BR-REG-015). An entry that isn't
     *     waitlisted gets 409 `invalid_status_change`, and one of a completed or cancelled
     *     competition 409 `competition_ended`. The registrant side is told (NTF-REG-003). An
     *     Administrator's opening of the entry is recorded as in `getEntry`.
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
     *     Competition Managers, Competition Responsibles and Administrators at any time (BR-REG-103). Everyone gets 409
     *     `competition_ended` once the competition is completed or cancelled (BR-REG-020). An entry already withdrawn or
     *     removed gets 409 `invalid_status_change`. Withdrawn is final. A freed place may promote
     *     the first of the waiting list (BR-REG-015). A caller who sees the entry but may not change
     *     it gets 403; one who may not see it gets 404. An Administrator's opening of the entry is
     *     recorded as in `getEntry`.
     */
    post: operations["withdrawEntry"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/health": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Whether the API runs and reaches its database
     * @description For the availability checks of operations.md §3 (BR-OPS-015). Needs no credential, also in
     *     closed mode (BR-API-024). The answer has no data and no reason, and is never cached.
     */
    get: operations["getHealth"];
    put?: never;
    post?: never;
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
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    /**
     * Get a competition for its managers
     * @description Every field of a competition of any status, its categories (with each category's version),
     *     extra field definitions, referee need, video settings and the setup checklist: the publish
     *     requirements of BR-CMP-020 that are not met, what the caller may do with the entries
     *     (`entryRights`) and which parts of the setup they may edit (`editRights`). The ETag is the competition's version, which every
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
  "/me/delegation-requests": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Guardian requests I may approve or reject
     * @description Pending guardian requests that the caller may decide (BR-ID-033): about themselves when they
     *     are 13 or older, and about the children they are an active guardian of. Oldest first. Left out:
     *     the caller's own requests (BR-ID-040), those older than 30 days and those whose child has turned
     *     18, also when no job has ended them yet. An Administrator's role adds nothing here: they decide
     *     a request through `listPersonDelegations` of the person.
     *
     *     An empty list for everyone else, a child under 13 included. Not paginated: one family is a
     *     short list.
     */
    get: operations["listDelegationRequestsToDecide"];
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
     *     here. A Club Representative who gets a member's contact details only because they are also an
     *     Administrator is recorded about the club, at most once an hour (`person_list_viewed`,
     *     BR-ADM-018).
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
  "/me/people": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The persons I act for, and my own guardian requests
     * @description The caller, the persons they act for now (authorization.md §6.1), and their own guardian
     *     requests (features/delegations.md §4). Only guardian links are returned until coaches and
     *     trusted helpers are built: such a link gives no rights yet (Q135).
     *
     *     `requests` holds the caller's pending requests, and those rejected or expired in the last 30
     *     days. A request shows only what the requester typed and when. It never shows that the person was
     *     found, who they are, or who can confirm or did reject the request (BR-ID-031). Approved and
     *     cancelled requests are left out, and so is a rejected or expired one when the caller has a newer
     *     request or an active link to the same person.
     *
     *     Not paginated: one family is a short list.
     */
    get: operations["listMyPeople"];
    put?: never;
    /**
     * Add a child
     * @description Adds a new child, or asks to become the guardian of one who is already in Judokisa
     *     (BR-ID-031 to BR-ID-036, BR-ID-049 to BR-ID-051). The caller doesn't choose which: the backend
     *     matches the name (ignoring case, accents and extra spaces) and the exact date of birth.
     *
     *     - **No match:** 201 `created`. The child is created with the caller as active guardian
     *       (`created_person`), and a requested membership when `clubId` was given.
     *     - **One match:** 201 `requested`. A guardian request is made and gives no access until somebody
     *       confirms it. The chosen club is not saved, and the answer doesn't say so. If the caller
     *       already has a pending request for the same person, that one is returned, as first typed.
     *     - **Several matches:** a given club may pick one of them. It never turns a match into "no
     *       match". If several remain: 409 `match_unclear`, and nothing is created.
     *
     *     **A `requested` answer reveals nothing but that a confirmation is needed.** It is built only
     *     from what the requester typed and from the request itself. It has the same fields whether or not
     *     the person has an account, a guardian or a club. `request.id` is the request's own ID, not the
     *     person's. Neither answer has a `Location` or `ETag` header.
     *
     *     Checked in this order, all of it before any matching: 422 `delegate_too_young` (the caller is
     *     under 18), 422 `unknown_field` or `validation_failed` (`required`, `too_long`, `invalid_date`,
     *     `out_of_range`, `invalid_value`; `club_not_approved` at `/clubId` for a club that is unknown or
     *     not approved), and 422 `child_not_minor` (18 or older on the day by the exact date of birth, in
     *     Finnish time).
     *
     *     Other 409 codes: `already_guardian` (the one match is a child the caller is already an active
     *     guardian of, so it tells nothing new), `idempotency_key_reused`, and `delegation_ended` (a
     *     repeat of a request whose link or guardian request has ended since). No problem has `params` or
     *     says how many persons matched.
     *
     *     Audited as `delegation_created`, with the status `active` or `requested`.
     */
    post: operations["addChild"];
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
  "/openapi.json": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The description of this API
     * @description This document: OpenAPI 3.1 as JSON, made from the version of the API that answers. It lists
     *     the operations that outside apps can use, and says for each whether it needs a key. Reading it
     *     needs none, also where the other operations require one.
     *     The answer is the same for every caller.
     */
    get: operations["getApiDescription"];
    put?: never;
    post?: never;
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
      path: {
        /** @description The person's ID. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    /**
     * A person's profile
     * @description The person as the caller may see them (authorization.md §8). Fields outside the caller's view
     *     are left out, never sent as null:
     *
     *     - **Basic** (every caller allowed here): everything the schema requires.
     *     - **Contact** (the person, a guardian, a trusted helper, an Administrator): also `phone`,
     *       `email`, `defaultCategoryCode` and `defaultWeightClass`.
     *
     *     A person the caller is not covered for gets the same 404 as an unknown ID (BR-AUTH-015): so does
     *     the requester of a guardian request that is pending, rejected or expired (BR-ID-034), and a
     *     former guardian from the child's 18th birthday, 00:00 Finnish time (BR-AUTH-008).
     *
     *     When the caller sees the contact view only as an Administrator, the opening is recorded as
     *     `person_viewed`, unless the caller already has such an entry about the person from the last
     *     hour. The limit is shared by every operation that records an opening. If a needed entry
     *     can't be written, no details are returned (BR-ADM-004).
     */
    get: operations["getPerson"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Change a person's profile
     * @description Changes the fields that are sent (features/identity-accounts.md BR-ID-022 to BR-ID-025). Each
     *     needs its capability (authorization.md §6.2): `edit_identity` for name, date of birth, gender,
     *     nationality and grade, `edit_public_profile` for avatar and visibility (BR-REC-010) and
     *     `edit_contact` for the rest. `getPerson` tells which ones the caller may
     *     change, in `fieldRights`.
     *
     *     One field that the caller may not change refuses the whole request, and nothing is saved
     *     (BR-AUTH-020): 403 `forbidden`, where `errors` has one issue for each refused field, with a
     *     `fieldRights` reason as its code. That includes `email` of a person who has an account, for
     *     every caller (`account_email`, BR-ID-024). A caller who sees the person but may change nothing,
     *     such as a Club Representative, also gets 403; one who may not see them gets 404.
     *
     *     403 `admin_required`: a date of birth that is already set would move the person across 13 or
     *     18 today, in either direction (exact date, Finnish time). Only an Administrator may do that
     *     (BR-ID-025). While the date of birth is empty, the person or a guardian may enter it
     *     (BR-ID-023), whatever age it gives. It can't be emptied.
     *
     *     422 `validation_failed` codes: `required` (null or empty where a value is needed), `too_long`,
     *     `invalid_date`, `out_of_range` (date of birth before 1.1.1900 or after today), `invalid_email`
     *     and `invalid_value` (also an avatar that doesn't exist or names a belt). The order of checks is 404, 400 `if_match_required`, 422, 403, 412. A
     *     caller who may see the person but has no `profile.edit` right for them at all gets 403
     *     first, whatever the request holds.
     *
     *     An Administrator's change of somebody else's contact fields is audited by field, without the
     *     values (BR-ADM-007). An Administrator's request that changes nothing is recorded as in
     *     `getPerson` (`person_viewed`), because the answer has the person's details (BR-ADM-004). A
     *     change is recorded every time.
     *
     *     This operation is served to a caller whose own date of birth is missing; every other operation
     *     answers them 409 `date_of_birth_required`.
     */
    patch: operations["updatePerson"];
    trace?: never;
  };
  "/persons/{personId}/claim-invitations": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person who gets their own login. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Invite a person to their own login
     * @description An active guardian of the person, or an Administrator, invites them to create an account for
     *     their existing Person, at any age (features/identity-accounts.md BR-ID-018, BR-ID-019). A
     *     pending invitation of the same person is revoked, and its link stops working, so this operation
     *     also makes a new link.
     *
     *     When inviting as an Administrator, `check` records how the address was verified outside
     *     Judokisa (BR-ADM-027). `checkNote` is required for `other`. Both fields give 422
     *     `validation_failed` when the caller invites as a guardian, also if they are an Administrator.
     *
     *     **The link and its token are never returned, to anyone.** They don't exist yet: the token is made
     *     when the message is sent, and only its hash is stored (ADR-0012 §3).
     *
     *     404 for a person the caller is not covered for, and 403 `forbidden` for a caller who sees them
     *     but may not invite. 409 `person_has_account` is checked before 409 `email_in_use` (an account
     *     already has the address, ignoring case; the guardian's own included, AC-ID-008). Other 409
     *     codes: `idempotency_key_reused`, and `invitation_not_pending` (a repeat of a request whose
     *     invitation has ended since). 422 `validation_failed` codes at `/email`: `required`, `too_long`,
     *     `invalid_email`. There is no `Location` header: an invitation has no address of its own.
     */
    post: operations["createClaimInvitation"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/persons/{personId}/delegations": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person whose delegations are listed. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    /**
     * Who can act for me, or for a child
     * @description Everyone who can act for the person now, blocked clubs, and what is pending (BR-ID-047). For the
     *     person at any age, their active guardians and an Administrator; anyone else gets 404.
     *
     *     **Names only.** No phone number, email or date of birth of anyone, and no person or account ID
     *     of the others (BR-ID-048). That includes the address of a pending own-login invitation, which
     *     only `listMyPeople` returns.
     *
     *     `actions` is what the caller may do to that row now. The client shows no other actions and
     *     needs no age or role rules. A coach or trusted helper is listed by name, but the link gives no
     *     rights and has no actions yet (Q135). A guardian link stops being listed on the person's 18th
     *     birthday, and a request 30 days after it was made, also when no job has ended them yet.
     *
     *     An Administrator who isn't the person's guardian is recorded as in `getPerson`
     *     (`person_viewed`, BR-ADM-004).
     */
    get: operations["listPersonDelegations"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/persons/{personId}/record": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * A person's private competitor record
     * @description What the public page shows, and also losses and every counted match (BR-REC-005), in one
     *     document. For the person, those who act for them, Club Representatives of a club where they
     *     have a confirmed membership and that they haven't blocked, and Administrators (BR-REC-006).
     *     Everyone else who is signed in gets the same 404 as for an unknown ID; so does a former
     *     guardian from the child's 18th birthday, 00:00 Finnish time (BR-AUTH-008). A caller who gets
     *     it only as an Administrator is recorded (`person_viewed`, BR-ADM-004).
     */
    get: operations["getCompetitorRecord"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/users/{personId}": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person's ID, also of one without an account. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    /**
     * A person's page for Administrators
     * @description Everything about one person (features/admin.md §4): their details, account, roles and family
     *     links. `updatePerson` changes the details, with this answer's `ETag` as `If-Match`.
     *
     *     Guardian rows include their own version, whether the caller can remove the guardian and
     *     whether the child needs a warning before removal (BR-ADM-025, BR-ADM-026). An own-login
     *     invitation that still works includes its ID and dates, without the address (BR-ADM-027).
     *
     *     Opening another person is recorded in the audit log as `person_viewed`, also when the caller
     *     is their guardian, but at most once an hour as in `getPerson` (BR-ADM-004). If a needed entry
     *     can't be written, the answer is an error without any details. Opening oneself isn't recorded.
     *
     *     A caller who isn't an Administrator gets 403, the same for an unknown ID.
     */
    get: operations["getUser"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/users/{personId}/history": {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person's ID. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    /**
     * A person's change history
     * @description The audit entries about the person, their account with its federation roles, and the
     *     delegations and own-login invitations in which they are the subject, newest first
     *     (BR-ADM-014, BR-ADM-028). What the person has done to others is not listed. Invitation
     *     entries never include the invited address.
     *
     *     The history holds the person's details, so reading another person's is recorded as
     *     `person_viewed`, at most once an hour as in `getPerson` (BR-ADM-004).
     *     Call `getUser` first and wait for its answer: then opening the page makes one entry.
     *
     *     A caller who isn't an Administrator gets 403, the same for an unknown ID.
     */
    get: operations["listUserHistory"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/users/search": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Find people to administer
     * @description Every person, with or without an account, except the erased (features/admin.md BR-ADM-001).
     *     `q` is the exact sign-in or contact email, or a name (every word found in the name, case and
     *     accents ignored). A search needs a `q` of at least two characters, a `role`, or the
     *     `accountStatus` `deactivated` or `blacklisted` (422 otherwise), so the register is never
     *     listed by default (BR-ADM-002). A result has no contact details, full date of birth or
     *     blacklist reason (BR-ADM-003). Ordered by last name, first name and ID, 50 to a page. The
     *     search text is personal data: it is sent in the body, not the URL (conventions §8), and never
     *     logged.
     */
    post: operations["searchUsers"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    AccountBlacklisting: {
      /** @description Facts only. Never shown to the person on the site. */
      reason: string;
    };
    AddChildResult:
      components["schemas"]["ChildCreated"] | components["schemas"]["GuardianRequested"];
    AdminGuardianRequest:
      | (components["schemas"]["AdminGuardianRequestDetails"] & {
          reason: {
            /**
             * @description Under 13 (also when the date of birth is unknown), or no active account.
             * @enum {string}
             */
            child: "under_13" | "no_active_account";
            /**
             * @description No effective guardian, or none with an active account.
             * @enum {string}
             */
            guardian: "no_guardian" | "no_active_guardian";
          };
        })
      | (components["schemas"]["AdminGuardianRequestDetails"] & {
          familyApprovers: {
            firstName: string;
            lastName: string;
          }[];
        });
    AdminGuardianRequestDetails: {
      /** @description Thirty days after the request or the child's 18th birthday in Finland, whichever comes first. */
      expiresAt: components["schemas"]["Timestamp"];
      id: components["schemas"]["Uuid"];
      requestedAt: components["schemas"]["Timestamp"];
      requester: {
        firstName: string;
        id: components["schemas"]["Uuid"];
        lastName: string;
      };
      subject: {
        birthYear: number | null;
        clubName: string | null;
        firstName: string;
        id: components["schemas"]["Uuid"];
        lastName: string;
      };
      /** @description The `If-Match` for approving or rejecting the request. */
      version: string;
    };
    AdminGuardianRequestList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["AdminGuardianRequest"][];
    };
    /** @description An account's status and federation roles. No personal data. */
    AdministeredAccount: {
      accountId: components["schemas"]["Uuid"];
      federationRoles: components["schemas"]["FederationRole"][];
      /** @enum {string} */
      status: "active" | "deactivated" | "blacklisted";
    };
    AdminTasks: {
      items: {
        count: number;
        /** @enum {string} */
        kind: "guardian_request";
      }[];
    };
    /** @description An OpenAPI 3.1 document. */
    ApiDescription: {
      components?: Record<string, never>;
      info: Record<string, never>;
      openapi: string;
      paths: Record<string, never>;
      servers?: Record<string, never>[];
      tags?: Record<string, never>[];
    };
    /**
     * @description A part of Finland.
     * @enum {string}
     */
    Area: "southwest" | "west" | "north" | "east" | "southeast" | "south";
    /**
     * @description A ready-made picture.
     * @enum {string}
     */
    AvatarName: "gi" | "short-hair" | "ponytail" | "fox" | "bear";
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
    /**
     * @description The belt colour of a grade.
     * @enum {string}
     */
    BeltColour: "white" | "yellow" | "orange" | "green" | "blue" | "brown" | "black";
    CancelCompetition: {
      /** @description Public text, Finnish required (BR-CMP-021). No personal data. */
      reason: components["schemas"]["LText"];
    };
    /**
     * @description A category of a competition. Ages are by year of birth: the year of the competition's `startsOn`
     *     minus the birth year; null is no limit. `weightClasses` are labels such as `-66`, `+100` or
     *     `open`, lightest first, and empty for kata and team categories. `maxEntries` is null when the
     *     category has no capacity.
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
    ChildCreated: {
      /** @enum {string} */
      outcome: "created";
      /** @description The new child, as in `listMyPeople`. */
      person: components["schemas"]["MyPerson"];
    };
    /**
     * @description A pending own-login invitation. Never has the link or the token (ADR-0012 §3). Nothing in it
     *     says that a message was sent or delivered.
     */
    ClaimInvitation: {
      createdAt: components["schemas"]["Timestamp"];
      /** @description The invited address. Erased when the invitation ends. */
      email: string;
      /** @description 14 days after creation, and moved to 14 days after sending when the message is sent. */
      expiresAt: components["schemas"]["Timestamp"];
      id: components["schemas"]["Uuid"];
    };
    /** @description Two first names and nothing else. */
    ClaimInvitationPreview: {
      /** @description Null when no guardian invited, but the federation did. */
      inviterFirstName: string | null;
      personFirstName: string;
    };
    ClaimInvitationToken: {
      /** @description The secret from the link. Never logged. */
      claimInvitationToken: string;
    };
    ClassResults: {
      /** @description Null when the class matches no category of the competition. */
      category: components["schemas"]["ResultsCategory"] | null;
      /** @description Everyone in the class; the placed ones first, by position. */
      competitors: components["schemas"]["ResultsCompetitor"][];
      /**
       * @description Names the class in addresses. It can change when the results are replaced.
       * @example t18-57
       */
      key: string;
      /** @description In number order. */
      matches: components["schemas"]["ResultsMatch"][];
      /**
       * @description As received.
       * @example T18-57
       */
      name: string;
      /** @description All placements received, by position. */
      placements: components["schemas"]["ResultsPlacement"][];
      status: components["schemas"]["ResultsStatus"];
      structure: components["schemas"]["ResultsStructure"];
      /** Format: date-time */
      updatedAt: string;
      /** @example -57 */
      weightClass: string | null;
    };
    ClubList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["ClubSummary"][];
    };
    ClubMedals: {
      bronze: number;
      gold: number;
      /** @example Oulun JK */
      name: string;
      rank: number;
      silver: number;
    };
    ClubMedalTable: {
      /** @description Only clubs with a medal. */
      clubs: components["schemas"]["ClubMedals"][];
    };
    ClubRef: {
      id: components["schemas"]["Uuid"];
      name: string;
    };
    /** @description A club in the public list. Never has representatives or members. */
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
    CompetitionHistoryRow: {
      category: {
        code: string;
        name: components["schemas"]["LText"];
      };
      classKey: components["schemas"]["RecordClassKey"];
      /** @description The club's name at the time. */
      club: string | null;
      competition: {
        id: components["schemas"]["Uuid"];
        name: string;
        slug: string;
      };
      /**
       * Format: date
       * @description The competition's first day.
       */
      date: string;
      placement: number | null;
      weightClass: string | null;
    };
    /**
     * @description The level of a competition.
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
     * @description The facts of a competition. `referees` is null when no referee target is set.
     *     `cancellationReason` is set only for a cancelled competition, and `previousEdition` only when the
     *     previous year's competition is public. `tabs` lists what the competition's page shows.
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
      /** @description Not translated. */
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
       * @description Drafts are never shown.
       * @enum {string}
       */
      status: "published" | "cancelled" | "completed";
      streetAddress: string | null;
      /** @description In the order the site shows them. */
      tabs: components["schemas"]["CompetitionTab"][];
      tatamiCount: number | null;
      venueName: string | null;
      weighIn: components["schemas"]["LText"] | null;
    };
    CompetitionResults: {
      classes: components["schemas"]["ListedClassResults"][];
      /** Format: date-time */
      publishedAt: string;
    };
    CompetitionSearch: {
      q: string;
    };
    CompetitionSearchResult: {
      /** @description More than these matched. */
      hasMore: boolean;
      past: components["schemas"]["CompetitionSummary"][];
      upcoming: components["schemas"]["CompetitionSummary"][];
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
    /** @description A competition in the calendar list. */
    CompetitionSummary: {
      area: components["schemas"]["Area"] | null;
      city: string | null;
      endsOn: components["schemas"]["Date"];
      id: components["schemas"]["Uuid"];
      level: components["schemas"]["CompetitionLevel"];
      /** @description Not translated. */
      name: string;
      registrationClosesAt: components["schemas"]["Timestamp"] | null;
      registrationOpensAt: components["schemas"]["Timestamp"] | null;
      registrationState: components["schemas"]["RegistrationState"];
      /** @description The last part of the competition's address on the site, `/kilpailut/<slug>`. */
      slug: string;
      startsOn: components["schemas"]["Date"];
      /**
       * @description Drafts are never listed.
       * @enum {string}
       */
      status: "published" | "cancelled" | "completed";
    };
    /**
     * @description A tab of the competition's page on the site.
     * @enum {string}
     */
    CompetitionTab:
      "overview" | "info" | "competitors" | "registration" | "match_list" | "results" | "video";
    /** @description A competition's video page. */
    CompetitionVideo: {
      /** @description Reserved for content next to the streams. Empty for now. */
      blocks: Record<string, never>[];
      competitionId: components["schemas"]["Uuid"];
      /** @description Not translated. */
      competitionName: string;
      layout: components["schemas"]["VideoLayout"];
      /** @description In tatami order. Empty when no stream is set. */
      streams: components["schemas"]["VideoStream"][];
    };
    CompetitorAchievements: {
      competitions: number;
      firstPlaces: number;
      secondPlaces: number;
      thirdPlaces: number;
      /** @description Wins over the whole career by the winning score. */
      winsByScore: {
        ippon: number;
        /** @description Wins received without score data. */
        notAvailable: number;
        other: number;
        wazaAri: number;
        yuko: number;
      };
    };
    CompetitorMatch: {
      category: components["schemas"]["RecordCategory"];
      classKey: components["schemas"]["RecordClassKey"];
      competition: components["schemas"]["RecordCompetition"];
      /**
       * Format: date
       * @description The competition's first day.
       */
      date: string;
      id: components["schemas"]["Uuid"];
      /** @description As received. An opponent who has no public page looks the same whatever the reason (BR-REC-021). */
      opponent: {
        club: string | null;
        name: string | null;
        /** @description For linking the name to the opponent's public page; null without one. */
        publicPageId: components["schemas"]["Uuid"] | null;
      };
      /** @description With the winning score `other`, why: a win reason of domain-model.md §7, such as walkover or hansoku_make. Null when not known. */
      otherReason: string | null;
      /**
       * @description Null when neither won (BR-REC-014).
       * @enum {string|null}
       */
      result: "win" | "loss" | null;
      /** @description round_1, round_2, quarter_final, semi_final, bronze, final or repechage; null when the data doesn't give it. */
      round: string | null;
      /**
       * @description Null when the data doesn't give it.
       * @enum {string|null}
       */
      techniqueType: "throw" | "hold" | "choke" | "armlock" | null;
      weightClass: string | null;
      /**
       * @description How the match was won, by either side (BR-REC-015). not_available: received without score data. Null when neither won.
       * @enum {string|null}
       */
      winningScore: "ippon" | "waza_ari" | "yuko" | "other" | "not_available" | null;
    };
    CompetitorPage: {
      /**
       * @description The chosen ready-made picture, or null for initials. The set of names may grow; show
       *     initials for one you don't know.
       */
      avatar: components["schemas"]["AvatarName"] | null;
      /** @description The belt to draw on the picture. Null without a picture. */
      avatarBelt: components["schemas"]["BeltColour"] | null;
      /** @description Clubs with a confirmed membership, in alphabetical order. */
      clubs: components["schemas"]["ClubRef"][];
      firstName: string;
      /** @description One item per category and weight class of a competition, newest first. */
      history: components["schemas"]["CompetitionHistoryRow"][];
      lastName: string;
      summary: components["schemas"]["CompetitorAchievements"];
    };
    CompetitorRecord: {
      achievements: components["schemas"]["CompetitorAchievements"];
      /** @description The rows of the public page, in its order, with wins and losses. */
      history: components["schemas"]["CompetitorRecordRow"][];
      /** @description Every counted match (BR-REC-013), newest first. */
      matches: components["schemas"]["CompetitorMatch"][];
      person: {
        /** @description As in `CompetitorPage`. */
        avatar: components["schemas"]["AvatarName"] | null;
        /** @description The belt to draw on the avatar (BR-REC-022). Null without an avatar. */
        avatarBelt: components["schemas"]["BeltColour"] | null;
        /** @description Clubs with a confirmed membership, in alphabetical order. */
        clubs: components["schemas"]["ClubRef"][];
        firstName: string;
        id: components["schemas"]["Uuid"];
        lastName: string;
      };
      /**
       * @description Whether the person's public page is visible. hidden: it is hidden in the settings. none: it isn't hidden, but the person has not competed or been entered (BR-REC-003).
       * @enum {string}
       */
      publicPage: "visible" | "hidden" | "none";
      totals: {
        losses: number;
        /** @description Null without wins and losses (BR-REC-017). */
        winPercentage: number | null;
        wins: number;
      };
    };
    CompetitorRecordRow: {
      category: components["schemas"]["RecordCategory"];
      classKey: components["schemas"]["RecordClassKey"];
      /** @description The club's name at the time. */
      club: string | null;
      competition: components["schemas"]["RecordCompetition"];
      /**
       * Format: date
       * @description The competition's first day.
       */
      date: string;
      losses: number;
      placement: number | null;
      weightClass: string | null;
      wins: number;
    };
    CompetitorSearch: {
      q: string;
    };
    CompetitorSearchItem: {
      /**
       * @description The chosen ready-made picture, or null for initials. The set of names may grow; show
       *     initials for one you don't know.
       */
      avatar: components["schemas"]["AvatarName"] | null;
      /** @description The belt to draw on the picture. Null without a picture. */
      avatarBelt: components["schemas"]["BeltColour"] | null;
      /** @description Clubs with a confirmed membership, in alphabetical order. */
      clubs: components["schemas"]["ClubRef"][];
      firstName: string;
      lastName: string;
      personId: components["schemas"]["Uuid"];
    };
    CompetitorSearchResult: {
      /** @description More than these matched. */
      hasMore: boolean;
      items: components["schemas"]["CompetitorSearchItem"][];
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
    DelegationRequestsToDecide: {
      items: components["schemas"]["DelegationRequestToDecide"][];
    };
    /** @description A pending guardian request that the caller may approve or reject. */
    DelegationRequestToDecide: {
      expiresAt: components["schemas"]["Timestamp"];
      id: components["schemas"]["Uuid"];
      /** @description The caller is the child. */
      isAboutMe: boolean;
      requestedAt: components["schemas"]["Timestamp"];
      requester: components["schemas"]["PersonName"];
      /** @description The child, whom the caller may already see. */
      subject: components["schemas"]["PersonSummary"];
      /** @description The `If-Match` for `approveDelegationRequest` and `rejectDelegationRequest`. */
      version: string;
    };
    /** @description A link or request after a decision. Nothing about its persons: the requester gets this too. */
    DelegationState: {
      /**
       * @description Null for `active`.
       * @enum {string|null}
       */
      endReason: "rejected" | "revoked" | "stepped_down" | null;
      id: components["schemas"]["Uuid"];
      /** @enum {string} */
      status: "active" | "rejected" | "revoked";
      type: components["schemas"]["DelegationType"];
      /** @description The same value as the `ETag`. */
      version: string;
    };
    /** @enum {string} */
    DelegationType: "guardian" | "coach" | "trusted_helper";
    /**
     * @description Which parts of the competition's setup the caller may edit, by the permission matrix alone:
     *     to show the other parts read-only (BR-CMP-014). Not part of the competition's `version`.
     *     Every operation checks its own permission.
     */
    EditRights: {
      /** @description Change the level to or from KV (BR-CMP-007). */
      canChangeKvLevel: boolean;
      /** @description Publish, cancel and complete (`competition.change_status`). Whether the competition's status allows it is a separate question. */
      canChangeStatus: boolean;
      /** @description Edit the logistics (`competition.edit_logistics`). */
      canEditLogistics: boolean;
      /** @description Edit the settings, categories and extra fields (`competition.edit_settings`). */
      canEditSettings: boolean;
      /** @description Edit the video page (`video.manage`). */
      canEditVideo: boolean;
    };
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
    EntryMove: {
      /** @default false */
      acceptWarnings: boolean;
      categoryId: components["schemas"]["Uuid"];
      /** @description Each entry once. */
      entries: {
        id: components["schemas"]["Uuid"];
        /** @description The `version` of the entry as last read, unchanged. */
        version: string;
      }[];
      /** @default false */
      overCapacity: boolean;
      weightClass: string;
    };
    /** @description IDs and codes only. Names come from `listCompetitionEntries`. */
    EntryMoveItem: {
      entryId: components["schemas"]["Uuid"];
      /**
       * Format: uuid
       * @description Set for `already_entered`.
       */
      otherEntryId: string | null;
      /**
       * @description `unchanged`: already in the class. `already_entered` only in a dry run: the person has
       *     another entry in the target category, or an earlier one of the selected goes there.
       * @enum {string}
       */
      outcome: "moved" | "unchanged" | "already_entered";
      /**
       * @description Marked as over capacity after the move (BR-REG-107). In a dry run, those that would be
       *     marked with `overCapacity`, not counting `already_entered` ones.
       */
      overCapacity: boolean;
      /** @enum {string} */
      status: "registered" | "waitlisted";
      /** @description The version after the move; in a dry run the current one. */
      version: string;
      /**
       * @description EntryWarnings of an entry that changes category. `age_ineligible` and
       *     `gender_ineligible` need `acceptWarnings`.
       */
      warnings: components["schemas"]["EntryWarning"][];
    };
    EntryMoveResult: {
      /** @description In request order. */
      entries: components["schemas"]["EntryMoveItem"][];
      /**
       * Format: uuid
       * @description Shared by the audit entries of the move. Null when nothing was moved.
       */
      moveId: string | null;
      /** @description The target as it was before the move. */
      target: {
        categoryId: components["schemas"]["Uuid"];
        /** @description The registered and waitlisted entries of the weight class. */
        entryIds: components["schemas"]["Uuid"][];
        /** @description In the category; null for no limit. */
        freePlaces: number | null;
        /** @description The category's capacity; null for no limit. */
        maxEntries: number | null;
        weightClass: string;
      };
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
      /** @description Move entries over capacity with `overCapacity` (BR-REG-107). */
      canExceedCapacity: boolean;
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
    /** @description A person on a card in My people. `getPerson` has the rest. */
    FamilyPerson: {
      /** @description By name. */
      clubs: components["schemas"]["PersonClub"][];
      /** Format: date */
      dateOfBirth: string | null;
      firstName: string;
      id: components["schemas"]["Uuid"];
      judoGrade: components["schemas"]["JudoGrade"] | null;
      lastName: string;
    };
    /** @enum {string} */
    FederationRole: "administrator" | "commission" | "competition_organizer" | "maintainer";
    FederationRoleGrant: {
      role: components["schemas"]["FederationRole"];
    };
    FieldIssue: {
      code: string;
      params?: components["schemas"]["MessageParams"];
      /** @description JSON Pointer (RFC 6901) to the field of the request body, e.g. `/q`. */
      pointer: string;
    };
    FieldRight: {
      canEdit: boolean;
      field: components["schemas"]["PersonField"];
      /**
       * @description Why the caller can't change the field; null when they can.
       *     `guardian_only`: it is the caller's own, and until they are 18 a guardian changes it;
       *     `avatar` and `publicPageVisible` until they are 13 (BR-REC-010).
       *     `account_email`: the address of the person's account, changed only by the account holder
       *     with a code (BR-ID-024). `not_allowed`: the caller may only look.
       * @enum {string|null}
       */
      reason: "guardian_only" | "account_email" | "not_allowed" | null;
    };
    FirstTimeProfile: {
      dateOfBirth: components["schemas"]["Date"];
      firstName: string;
      gender: components["schemas"]["Gender"];
      lastName: string;
    };
    /** @enum {string} */
    Gender: "woman" | "man" | "unspecified";
    /** @description Nothing about the matched person, and nothing that depends on them (BR-ID-031). */
    GuardianRequested: {
      /** @enum {string} */
      outcome: "requested";
      /** @description The pending request, as in `listMyPeople`. */
      request: components["schemas"]["MyGuardianRequest"];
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
    JudoGrade:
      | "kyu6"
      | "kyu5"
      | "kyu4"
      | "kyu3"
      | "kyu2"
      | "kyu1"
      | "dan1"
      | "dan2"
      | "dan3"
      | "dan4"
      | "dan5"
      | "dan6"
      | "dan7"
      | "dan8"
      | "dan9"
      | "dan10";
    JudoShiaiExportState: {
      lastDownload: {
        /** Format: date-time */
        downloadedAt: string;
        downloadedBy: {
          name: string;
        };
      } | null;
      outOfDate: boolean;
    };
    /** @enum {string} */
    Language: "fi" | "en";
    ListedClassResults: {
      /** @description Null when the class matches no category of the competition. */
      category: components["schemas"]["ResultsCategory"] | null;
      /** @description Everyone in the class. */
      competitorCount: number;
      /** @description Everyone in the class, the placed ones first. Some have no placement. */
      competitors: components["schemas"]["ResultsCompetitor"][];
      /**
       * @description Names the class in addresses. It can change when the results are replaced.
       * @example t18-57
       */
      key: string;
      /**
       * @description As received.
       * @example T18-57
       */
      name: string;
      /** @description All placements received, by position. */
      placements: components["schemas"]["ResultsPlacement"][];
      status: components["schemas"]["ResultsStatus"];
      /** @example -57 */
      weightClass: string | null;
    };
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
    /** @description Text in Finnish and English. `en` may be null; then show the Finnish text. */
    LText: {
      en: string | null;
      fi: string;
    };
    /** @description A category as its managers see it; `Category` plus its version, whether it has entries and the entries of each weight class. */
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
      /**
       * @description The entries of each weight class, as numbers only: one item per label of
       *     `weightClasses`, in the same order (BR-REG-121, BR-REG-123).
       */
      weightClassEntries: components["schemas"]["WeightClassEntries"][];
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
      editRights: components["schemas"]["EditRights"];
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
    /** @description Values that go with a code, such as IDs, numbers and allowed values. Never personal data. */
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
    /**
     * @description The caller's own request to become a guardian. Holds only what the caller typed and the
     *     state of the request, never anything about a person in Judokisa (BR-ID-031).
     */
    MyGuardianRequest: {
      /** @description True while pending. */
      canCancel: boolean;
      /**
       * Format: date-time
       * @description When it was rejected or expired; null while pending.
       */
      endedAt: string | null;
      /** @description Always 30 days after `requestedAt`. */
      expiresAt: components["schemas"]["Timestamp"];
      /** @description As the caller typed it. */
      firstName: string;
      /** @description The request's own ID, for `revokeDelegation`. Not a person's ID. */
      id: components["schemas"]["Uuid"];
      /** @description As the caller typed it. */
      lastName: string;
      requestedAt: components["schemas"]["Timestamp"];
      /**
       * @description `expired`: nobody decided it in time. Decided by the clock, also when no job has ended the
       *     request yet (BR-ID-035).
       * @enum {string}
       */
      state: "pending" | "rejected" | "expired";
      /** @description The `If-Match` for `revokeDelegation`. */
      version: string;
    };
    MyPeople: {
      /** @description False for a caller under 18, who would get 422 `delegate_too_young`. */
      canAddChild: boolean;
      /** @description The caller. */
      me: components["schemas"]["FamilyPerson"];
      /** @description By last and first name. */
      people: components["schemas"]["MyPerson"][];
      /** @description Newest first. */
      requests: components["schemas"]["MyGuardianRequest"][];
    };
    /** @description A person the caller acts for. */
    MyPerson: {
      /**
       * @description The email of the person's own account; null when they have none. Left out for a caller
       *     without `view_contact` for the person, such as a coach.
       */
      accountEmail?: string | null;
      /**
       * @description What the caller may do now. `step_down`: `revokeDelegation`. `invite_to_own_login`:
       *     `createClaimInvitation`, also to replace a pending invitation; absent when the person
       *     has an account. `revoke_invitation`: `revokeClaimInvitation`.
       */
      actions: ("step_down" | "invite_to_own_login" | "revoke_invitation")[];
      /**
       * @description The person's pending own-login invitation, whoever made it; null when there is none or
       *     it has expired. Left out for a caller who may not invite. Never has the link or token.
       */
      claimInvitation?: components["schemas"]["ClaimInvitation"] | null;
      /** @description The caller's link, for `revokeDelegation`. */
      delegationId: components["schemas"]["Uuid"];
      /** @description The `If-Match` for `revokeDelegation`. */
      delegationVersion: string;
      /** @description The person has their own login. */
      hasAccount: boolean;
      person: components["schemas"]["FamilyPerson"];
      relationship: components["schemas"]["DelegationType"];
    };
    /** @description The child as the guardian knows them. Text is trimmed, extra spaces removed. */
    NewChild: {
      /**
       * Format: uuid
       * @description Optional. An approved club from `listClubs` (BR-ID-051).
       */
      clubId?: string | null;
      dateOfBirth: components["schemas"]["Date"];
      firstName: string;
      gender: components["schemas"]["Gender"];
      lastName: string;
    };
    NewClaimInvitation: {
      check?: components["schemas"]["VerificationCheck"]["check"];
      checkNote?: components["schemas"]["VerificationCheck"]["checkNote"];
      /**
       * Format: email
       * @description The person's own address. Trimmed. No account may have it.
       */
      email: string;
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
    /** @description What every paged list has. */
    PageInfo: {
      /** @description Cursor for the next page; null on the last page. */
      nextCursor: string | null;
    };
    /**
     * @description A person as the caller may see them. The fields that are not required are left out for a
     *     caller without the contact view (authorization.md §8).
     */
    Person: {
      /** @description The ready-made avatar; null for initials (BR-REC-007). */
      avatar: components["schemas"]["AvatarName"] | null;
      /**
       * @description The belt of the person's grade, white without one (BR-REC-022). Given also without an
       *     avatar, so that the choices can be shown with it. It can't be changed.
       */
      avatarBelt: components["schemas"]["BeltColour"];
      /** @description By name. */
      clubs: components["schemas"]["PersonClub"][];
      /**
       * Format: date
       * @description Null only for a migrated person; they count as a minor until it is entered.
       */
      dateOfBirth: string | null;
      /** @description The category code that pre-fills a registration (BR-REG-008). */
      defaultCategoryCode?: string | null;
      /** @description The weight class label that pre-fills a registration (BR-REG-009). */
      defaultWeightClass?: string | null;
      /**
       * @description The account's address for a person with an account, otherwise the person's own contact
       *     address (BR-ID-024).
       */
      email?: string | null;
      /**
       * @description One item for each PersonField in this answer. A new date of birth can still get 403
       *     `admin_required`, which depends on the date.
       */
      fieldRights: components["schemas"]["FieldRight"][];
      firstName: string;
      gender: components["schemas"]["Gender"];
      id: components["schemas"]["Uuid"];
      /** @description Null when it is not known. */
      judoGrade: components["schemas"]["JudoGrade"] | null;
      lastName: string;
      /**
       * @description IOC code.
       * @example FIN
       */
      nationality: string;
      phone?: string | null;
      /** @description False when the public competitor page is hidden (BR-REC-009). */
      publicPageVisible: boolean;
      /** @description The same value as the `ETag`, for `If-Match` on `updatePerson`. */
      version: string;
    };
    /** @description A membership that has not ended. */
    PersonClub: {
      /** @description The club's ID. */
      id: components["schemas"]["Uuid"];
      name: string;
      /**
       * @description `requested` until the club confirms it.
       * @enum {string}
       */
      status: "requested" | "confirmed";
    };
    PersonDelegations: {
      /** @description Clubs whose representatives are blocked, by name. */
      blockedClubs: components["schemas"]["ClubRef"][];
      /**
       * @description The pending own-login invitation, without its address; null when there is none or it has
       *     expired.
       */
      claimInvitation: {
        /** @description `revoke`: `revokeClaimInvitation`. */
        actions: "revoke"[];
        expiresAt: components["schemas"]["Timestamp"];
        id: components["schemas"]["Uuid"];
      } | null;
      /** @description The clubs with a confirmed membership whose representatives are not blocked, by name. */
      clubs: {
        club: components["schemas"]["ClubRef"];
        /** @description By name; empty when the club has none now. */
        representatives: components["schemas"]["PersonName"][];
      }[];
      /** @description Active links. Guardians, then coaches, then trusted helpers, each by name. */
      delegates: {
        /**
         * @description Both are `revokeDelegation`: `step_down` on the caller's own link, `revoke` for an
         *     Administrator on another's.
         */
        actions: ("step_down" | "revoke")[];
        /** @description The link's ID. */
        id: components["schemas"]["Uuid"];
        /** @description The caller is this delegate. */
        isMe: boolean;
        name: components["schemas"]["PersonName"];
        /**
         * @description `administrator_only`: a guardian who is not the caller, whom only an Administrator
         *     can remove (BR-ID-039). Null when there are actions or nothing to explain, as for a
         *     coach.
         * @enum {string|null}
         */
        noActionReason: "administrator_only" | null;
        type: components["schemas"]["DelegationType"];
        /** @description The `If-Match` for `revokeDelegation`. */
        version: string;
      }[];
      /** @description The caller is the person. */
      isMe: boolean;
      /**
       * @description True when the caller is the person and under 13: a guardian manages these, and every
       *     `actions` is empty.
       */
      managedByGuardian: boolean;
      person: components["schemas"]["PersonSummary"];
      /** @description Pending guardian requests, oldest first. */
      requests: {
        /**
         * @description `approveDelegationRequest` and `rejectDelegationRequest`: both or neither. Neither
         *     on a request the caller made.
         */
        actions: ("approve" | "reject")[];
        expiresAt: components["schemas"]["Timestamp"];
        id: components["schemas"]["Uuid"];
        requestedAt: components["schemas"]["Timestamp"];
        requester: components["schemas"]["PersonName"];
        type: components["schemas"]["DelegationType"];
        /** @description The `If-Match` for approving and rejecting. */
        version: string;
      }[];
    };
    /**
     * @description A field that `updatePerson` takes.
     * @enum {string}
     */
    PersonField:
      | "firstName"
      | "lastName"
      | "dateOfBirth"
      | "gender"
      | "nationality"
      | "judoGrade"
      | "phone"
      | "email"
      | "defaultCategoryCode"
      | "defaultWeightClass"
      | "avatar"
      | "publicPageVisible";
    /** @description A name and nothing else (BR-ID-048). */
    PersonName: {
      firstName: string;
      lastName: string;
    };
    /**
     * @description Send only what changes. Null empties a field that allows it. Text is trimmed. The default
     *     category and weight class are saved as given and not checked against any competition.
     */
    PersonPatch: {
      /** @description Null for initials. The belt can't be chosen (BR-REC-022). */
      avatar?: components["schemas"]["AvatarName"] | null;
      dateOfBirth?: components["schemas"]["Date"];
      defaultCategoryCode?: string | null;
      defaultWeightClass?: string | null;
      /** Format: email */
      email?: string | null;
      firstName?: string;
      gender?: components["schemas"]["Gender"];
      judoGrade?: components["schemas"]["JudoGrade"] | null;
      lastName?: string;
      /** @description IOC code. */
      nationality?: string;
      phone?: string | null;
      publicPageVisible?: boolean;
    };
    PersonSummary: {
      firstName: string;
      /** Format: uuid */
      id: string;
      lastName: string;
    };
    /**
     * @description RFC 9457 Problem Details, sent as `application/problem+json`. `code` and `params` are for your
     *     app; `detail` is for developers and not meant to be shown to users. No field contains personal
     *     data.
     */
    Problem: {
      code: components["schemas"]["ProblemCode"];
      detail?: string;
      /** @description Field-level problems, for `validation_failed`. */
      errors?: components["schemas"]["FieldIssue"][];
      params?: components["schemas"]["MessageParams"];
      status: number;
      title: string;
      /** @description Identifies the request. Quote it when you report a problem. */
      traceId?: string;
      /**
       * Format: uri
       * @description `https://judokisa.fi/api/problems/<code with dashes>`
       */
      type: string;
    };
    /**
     * @description Stable machine-readable code. Each operation lists its codes; accept codes you do not know.
     * @example malformed_request
     * @example multiple_credentials
     * @example if_match_required
     * @example unauthenticated
     * @example forbidden
     * @example operation_not_offered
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
              /** @description The year only. */
              birthYear: number | null;
              /** @description The club at registration. */
              club: components["schemas"]["ClubRef"] | null;
              firstName: string;
              /** @description The grade at registration. */
              grade: string | null;
              lastName: string;
              /** @description IOC code. */
              nationality: string;
              /** @description The person's ID, for `getCompetitorPage`. Only in an individual category and only when the person has a public page; otherwise the field is left out, without a reason. */
              publicPageId?: components["schemas"]["Uuid"];
            }[];
          }[];
          /** @description Null for kata and team. */
          weightClass: string | null;
        }[];
      }[];
      registeredCount: number;
      waitlistedCount: number;
    };
    /** @description A class of the results that matches no category of the competition is under the name received, in the code and in the name, without a weight class (BR-RES-022). */
    RecordCategory: {
      code: string;
      name: components["schemas"]["LText"];
    };
    /** @description The `classKey` of the class in the competition's published results, for `getClassResults`. Null when the row is of no published class, such as a competition without results. */
    RecordClassKey: string | null;
    RecordCompetition: {
      id: components["schemas"]["Uuid"];
      name: string;
      slug: string;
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
     * @description `open` while registration is open and places are left, `full` while open with no places left (new
     *     entries go to a waiting list), `not_open_yet` before `registrationOpensAt`, otherwise `closed`.
     *     Cancelled and completed competitions are `closed`.
     * @enum {string}
     */
    RegistrationState: "not_open_yet" | "open" | "full" | "closed";
    ResultsCategory: {
      /** @example T18 */
      code: string;
      name: components["schemas"]["LText"];
    };
    ResultsCompetitor: {
      /** @description As received. */
      club: string | null;
      /** @description Null when the name is not known. */
      name: string | null;
      /** @description The person's ID, for `getCompetitorPage`. Otherwise left out, without a reason. */
      publicPageId?: components["schemas"]["Uuid"];
      ref: components["schemas"]["ResultsRef"];
    };
    ResultsCounts: {
      classes: number;
      competitors: number;
      linkedCompetitors: number;
      /** @description Without byes. */
      matches: number;
      placements: number;
    };
    ResultsMatch: {
      /** @description Null when not known yet, or in a bye. */
      blue: components["schemas"]["ResultsRef"] | null;
      /** @description The length of golden score alone when there was one. */
      durationSeconds: number | null;
      goldenScore: boolean;
      isBye: boolean;
      /** @description Unique in the class. */
      number: number;
      /** @description With the winning score `other`, why, or why neither won, such as `walkover` or `hansoku_make`. Null when not known. */
      otherReason: string | null;
      /** @description Null without score data. */
      score: {
        blue: components["schemas"]["ResultsSideScore"];
        white: components["schemas"]["ResultsSideScore"];
      } | null;
      status: components["schemas"]["ResultsStatus"];
      /** @description As `blue`. */
      white: components["schemas"]["ResultsRef"] | null;
      /** @enum {string|null} */
      winner: "blue" | "white" | null;
      /**
       * @description How the match was won. `not_available`: there is no score data. Null when neither won.
       * @enum {string|null}
       */
      winningScore: "ippon" | "waza_ari" | "yuko" | "other" | "not_available" | null;
    };
    ResultsPlacement: {
      position: number;
      ref: components["schemas"]["ResultsRef"];
    };
    ResultsPool: {
      matches: number[];
      /** @example A */
      name: string;
      /** @description In the order to show them. */
      rows: {
        /** @description Standings points. Null when a won match has no known winning score. */
        points: number | null;
        /** @description The place in the pool. Null without one. */
        rank: number | null;
        ref: components["schemas"]["ResultsRef"];
        wins: number;
        /** @description None of their matches in the pool count. */
        withdrew: boolean;
      }[];
    };
    /**
     * @description Names one of `competitors`. Valid only among those beside it, in this answer.
     * @example c1
     */
    ResultsRef: string;
    ResultsSideScore: {
      hansokuMake: boolean;
      ippon: number;
      shido: number;
      wazaAri: number;
      yuko: number;
    };
    /** @enum {string} */
    ResultsStatus: "scheduled" | "in_progress" | "finished";
    /**
     * @description How the matches, named by their numbers, hang together. With `unknown` and `best_of_three`
     *     only `kind` is given. Position *n* of a round is fed by positions 2*n*−1 and 2*n* of the
     *     round before it.
     */
    ResultsStructure: {
      bronze?: number[];
      /** @enum {string} */
      kind: "knockout" | "pool" | "two_pools" | "best_of_three" | "unknown";
      pools?: components["schemas"]["ResultsPool"][];
      /** @description Rounds in order. The bronze matches are their last stage. */
      repechage?: {
        matches: number[];
      }[];
      /** @description From the first round to the final; matches from the top of the bracket down. */
      rounds?: {
        matches: number[];
        /** @enum {string} */
        name:
          "round_1" | "round_2" | "quarter_final" | "semi_final" | "final" | "repechage" | "bronze";
      }[];
    };
    ResultsUpload: {
      counts: components["schemas"]["ResultsCounts"];
      id: components["schemas"]["Uuid"];
      isShown: boolean;
      /** Format: date-time */
      publishedAt: string;
      /** @description Null for a local import (BR-RES-031). */
      publishedBy: {
        name: string;
      } | null;
      /** @description Those that were accepted. */
      warnings: components["schemas"]["ResultsWarning"][];
    };
    ResultsUploadList: {
      items: components["schemas"]["ResultsUpload"][];
      nextCursor: string | null;
      /**
       * @description Whether the caller can upload now: `open`; `not_open` (they may, but not yet, or not for
       *     a draft or cancelled competition); `ended` (they could until the competition was
       *     completed or cancelled); `not_allowed`.
       * @enum {string}
       */
      uploadState: "open" | "not_open" | "ended" | "not_allowed";
    };
    ResultsUploadOutcome: {
      counts: components["schemas"]["ResultsCounts"];
      /**
       * @description `would_publish` (dry run), `published`, or `unchanged` when these results are shown
       *     already.
       * @enum {string}
       */
      outcome: "would_publish" | "published" | "unchanged";
      /**
       * @description Who is behind the warnings `unlinked_competitor`, as received, for the uploader only
       *     (Q167). Competitors without a name are only counted, in `unknown_competitor`.
       */
      unlinkedCompetitors: {
        className: string;
        club: string | null;
        firstName: string | null;
        lastName: string | null;
      }[];
      /**
       * @description Which results are shown now, for `If-Match` when publishing. Also before the first ones
       *     are published.
       */
      version: string;
      warnings: components["schemas"]["ResultsWarning"][];
    };
    ResultsWarning: {
      /** @description As received; null when it is about the whole competition. */
      className: string | null;
      code: components["schemas"]["ResultsWarningCode"];
      count: number;
    };
    /**
     * @description What publishing needs accepted (BR-RES-018): `placements_disagree` (with the matches),
     *     `unknown_competitor` (in no file), `unfinished_class`, `date_unreadable`,
     *     `unlinked_competitor` (no entry), `unmatched_class` (no such class in Judokisa) and
     *     `missing_class` (shown now but not in these files).
     * @enum {string}
     */
    ResultsWarningCode:
      | "placements_disagree"
      | "unknown_competitor"
      | "unfinished_class"
      | "date_unreadable"
      | "unlinked_competitor"
      | "unmatched_class"
      | "missing_class";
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
    /** @description The sign-in address is `email` of the person. */
    UserAccount: {
      /** @description Set only while the account is blacklisted. */
      blacklistedAt: components["schemas"]["Timestamp"] | null;
      /** @description Set only while the account is blacklisted. For Administrators only. */
      blacklistReason: string | null;
      /** @description Set only while the account is deactivated. */
      deactivatedAt: components["schemas"]["Timestamp"] | null;
      id: components["schemas"]["Uuid"];
      /** @description Null when they have not signed in since this was first kept. */
      lastSignInAt: components["schemas"]["Timestamp"] | null;
      /** @enum {string} */
      status: "active" | "deactivated" | "blacklisted";
    };
    UserHistory: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["UserHistoryEntry"][];
    };
    UserHistoryEntry: {
      /**
       * @description What happened: `person_viewed`, `person_changed`, `federation_role_granted`,
       *     `federation_role_removed`, `account_deactivated`, `account_blacklisted`,
       *     `account_reactivated`, `delegation_created`, `delegation_approved`,
       *     `delegation_rejected`, `delegation_revoked`, `delegation_expired`,
       *     `delegation_request_expired`, `claim_invitation_created`, `claim_invitation_revoked`,
       *     `claim_invitation_expired` or `claim_invitation_accepted`. More can be added; show an
       *     unknown one as it is.
       * @example person_changed
       */
      action: string;
      /** @description Who did it. Null when it was nobody's account; `via` then tells what it was. */
      actor: components["schemas"]["PersonSummary"] | null;
      /** @description The new values of what changed; null when there are none. */
      after: components["schemas"]["UserHistoryValues"] | null;
      /** @description The earlier values of what changed; null when there were none. */
      before: components["schemas"]["UserHistoryValues"] | null;
      /** @description The delegation that the entry is about; null for other entries. */
      delegation: {
        delegate: components["schemas"]["PersonSummary"];
        type: components["schemas"]["DelegationType"];
      } | null;
      /**
       * @description Contact fields that an Administrator changed. Only the fields are recorded, not what
       *     they were or are.
       */
      fieldsWithoutValues: components["schemas"]["PersonField"][];
      id: components["schemas"]["Uuid"];
      occurredAt: components["schemas"]["Timestamp"];
      /**
       * @description As whom: `self`, `guardian` or `administrator`; or `job:<name>` or `command:<name>`
       *     without an actor.
       */
      via: string | null;
    };
    /**
     * @description By field. `person_changed`: fields of the person. Roles: `role`. Account statuses: `status`
     *     and, while blacklisted, `blacklistReason`. Delegations: `status` and, when ended,
     *     `endReason`. Own-login invitations: `status` and, in `after`, `personId` and `kind`.
     *     Administrator guardian approvals and invitations also include `check` and, if entered,
     *     `checkNote`.
     */
    UserHistoryValues: {
      [key: string]: string | boolean | null;
    };
    /** @description Only guardian rows include `version`, `canRemove` and `leavesChildWithoutSupport`. */
    UserLink: {
      /** @description The caller may remove this active guardian as an Administrator (BR-ADM-025). */
      canRemove?: boolean;
      /**
       * Format: date
       * @description The child's 18th birthday, from which an active guardian link gives no access. Null for
       *     other links and requests, and when the date of birth is missing.
       */
      endsOn: string | null;
      /** @description The delegation's ID. */
      id: components["schemas"]["Uuid"];
      /** @description True on an active guardian of this person whose removal would invalidate their working own-login invitation (BR-ID-019). */
      invalidatesClaimInvitation?: boolean;
      /**
       * @description Removing this active guardian would leave no other active guardian who can sign in,
       *     and the child is under 13 or has no active account (BR-ADM-026). A missing birth date
       *     counts as under 13. This is a warning and does not prevent removal.
       */
      leavesChildWithoutSupport?: boolean;
      /** @description Who in the family may decide the open guardian request now, or administrator if nobody in the family may (BR-ADM-021). */
      pendingRequest?: {
        /** @enum {string} */
        approver: "administrator" | "child" | "guardian" | "child_or_guardian";
        expiresAt: components["schemas"]["Timestamp"];
      };
      /** @description The other person. */
      person: components["schemas"]["PersonSummary"];
      requestedAt: components["schemas"]["Timestamp"];
      /**
       * @description `requested` is an open guardian request, which gives no access.
       * @enum {string}
       */
      status: "requested" | "active";
      type: components["schemas"]["DelegationType"];
      /** @description The guardian row's version, used as `If-Match` for `revokeDelegation`. */
      version?: string;
    };
    /**
     * @description A person for an Administrator (features/admin.md §4). The roles and links are those that count
     *     now, whether or not a job has ended the others yet.
     */
    UserPage: {
      /** @description Null for a person without a login. */
      account: components["schemas"]["UserAccount"] | null;
      /** @description For whom the person can act, and for whom they ask to. Active links first. */
      actsFor: components["schemas"]["UserLink"][];
      /**
       * @description The children for whom nobody could sign in if this account were deactivated or
       *     blacklisted: the child has no active account, and no other guardian of theirs has one.
       *     For the warning before the action. By name.
       */
      childrenLeftAlone: components["schemas"]["PersonSummary"][];
      /** @description The person's own-login invitation if it still works, otherwise null. */
      claimInvitation: {
        createdAt: components["schemas"]["Timestamp"];
        expiresAt: components["schemas"]["Timestamp"];
        id: components["schemas"]["Uuid"];
      } | null;
      /**
       * @description Others who can act for the person as a representative of their club: the membership is
       *     confirmed and the person hasn't blocked the club.
       */
      clubRepresentatives: {
        club: components["schemas"]["ClubRef"];
        person: components["schemas"]["PersonSummary"];
      }[];
      /** @description The latest competition first, in any status. */
      competitionRoles: {
        competition: {
          id: components["schemas"]["Uuid"];
          name: string;
          slug: string;
          startsOn: components["schemas"]["Date"];
          status: components["schemas"]["CompetitionStatus"];
        };
        role: components["schemas"]["StaffRole"];
      }[];
      /** @description Who can act for the person, and who asks to. Active links first. */
      delegates: components["schemas"]["UserLink"][];
      /** @description When the person was erased; null for everyone else. Nothing can be changed then. */
      erasedAt: components["schemas"]["Timestamp"] | null;
      /** @description Empty without an account. They give no rights unless the account is active. */
      federationRoles: {
        /** @description Null when it isn't known, as for a role from the seed. */
        grantedAt: components["schemas"]["Timestamp"] | null;
        /** @description Null when nobody gave it, as for the first Administrator. */
        grantedBy: components["schemas"]["PersonSummary"] | null;
        role: components["schemas"]["FederationRole"];
      }[];
      /** @description The caller is the person. */
      isMe: boolean;
      /** @description As `getPerson` gives it to the caller. */
      person: components["schemas"]["Person"];
      /** @description The clubs whose Club Representative the person is, by name. */
      representedClubs: components["schemas"]["ClubRef"][];
    };
    UserSearch: {
      /** @enum {string} */
      accountStatus?: "active" | "deactivated" | "blacklisted";
      /** @description The `nextCursor` of the previous page of the same search. */
      cursor?: string | null;
      hasLogin?: boolean;
      q?: string;
      /** @enum {string} */
      role?: "administrator" | "commission" | "competition_organizer" | "maintainer";
    };
    UserSearchList: components["schemas"]["PageInfo"] & {
      items: components["schemas"]["UserSearchResult"][];
    };
    UserSearchResult: {
      birthYear: number | null;
      clubName: string | null;
      federationRoles: ("administrator" | "commission" | "competition_organizer" | "maintainer")[];
      /** @enum {string} */
      loginStatus: "none" | "active" | "deactivated" | "blacklisted";
      name: string;
      personId: components["schemas"]["Uuid"];
    };
    /**
     * Format: uuid
     * @description A UUID that grows with time (version 7).
     */
    Uuid: string;
    /** @description How an Administrator checked a matter outside Judokisa (BR-ADM-023, BR-ADM-027). */
    VerificationCheck: {
      /** @enum {string} */
      check?: "club" | "phone" | "in_person" | "other";
      /** @description Required and non-blank when check is `other`; otherwise optional. */
      checkNote?: string;
    };
    /**
     * @description `grid` shows every stream; `single_with_selector` shows one large stream and a selector for the tatami (mat).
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
    /** @description One tatami's (mat's) stream. */
    VideoStream: {
      /**
       * Format: uri
       * @description The player address, on www.youtube-nocookie.com or player.vimeo.com. Load it only after the
       *     viewer starts the video.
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
    WeightClassEntries: {
      /** @description True when the class has entries in any status; it cannot be removed (BR-CMP-017). */
      hasEntries: boolean;
      /** @description True when the class has entries and all of them are withdrawn or removed. */
      onlyWithdrawnOrRemoved: boolean;
      /** @description Entries in status `registered`. */
      registeredCount: number;
      /** @description Entries in status `waitlisted`. */
      waitlistedCount: number;
      weightClass: string;
    };
  };
  responses: {
    /**
     * @description The request was not accepted. Codes:
     *
     *     - `malformed_request`: the body is not valid JSON.
     *     - `multiple_credentials`: both an app key and an `Authorization` header were sent.
     */
    BadBody: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /**
     * @description The request was not accepted. Codes:
     *
     *     - `multiple_credentials`: both an app key and an `Authorization` header were sent.
     */
    BadCredentials: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /**
     * @description The request was not accepted. Codes:
     *
     *     - `malformed_request`: a query parameter has a value that isn't allowed or is given twice, or the `cursor` is from another list or too old.
     *     - `multiple_credentials`: both an app key and an `Authorization` header were sent.
     */
    BadQuery: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description Malformed request, missing If-Match or more than one credential. */
    BadRequest: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /** @description The competition's address has changed. `Location` has the current one. */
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
    /**
     * @description The server failed. Try again later. Codes:
     *
     *     - `internal_error`: an unexpected error. Quote the `traceId` when you report it.
     */
    InternalError: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /**
     * @description Nothing to show. Codes:
     *
     *     - `not_found`: it doesn't exist or isn't visible to you. The two look the same.
     */
    NotFound: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /**
     * @description The body is too large. Codes:
     *
     *     - `payload_too_large`: the body is over the size limit.
     */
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
    /**
     * @description Temporarily unavailable. Codes:
     *
     *     - `service_unavailable`: the request couldn't be handled just now, and nothing was changed. Try again after a few seconds, or as long as `Retry-After` says.
     */
    ServiceUnavailable: {
      headers: {
        "Retry-After": components["headers"]["RetryAfter"];
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /**
     * @description Too many requests. Codes:
     *
     *     - `rate_limited`: a limit was passed. Wait as long as `Retry-After` says.
     */
    TooManyRequests: {
      headers: {
        "Retry-After": components["headers"]["RetryAfter"];
        [name: string]: unknown;
      };
      content: {
        "application/problem+json": components["schemas"]["Problem"];
      };
    };
    /**
     * @description No valid credential. Codes:
     *
     *     - `unauthenticated`: the key or sign-in is unknown, expired or revoked, or one is required and none was sent. The answer doesn't say which.
     */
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
    /**
     * @description The body has the wrong type. Codes:
     *
     *     - `unsupported_media_type`: the body is not the type that the operation takes.
     */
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
    /** @description The account's ID, not its person's. */
    AccountId: components["schemas"]["Uuid"];
    CategoryId: components["schemas"]["Uuid"];
    /** @description The competition's ID, not its slug. */
    CompetitionId: components["schemas"]["Uuid"];
    /** @description The competition's ID or its slug. */
    CompetitionKey: string;
    /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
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
    /** @description Maximum items in one page. */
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
        "application/json":
          components["schemas"]["FirstTimeProfile"] | components["schemas"]["ClaimInvitationToken"];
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
  blacklistAccount: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["AccountBlacklisting"];
      };
    };
    responses: {
      /** @description The account after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdministeredAccount"];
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
  deactivateAccount: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The account after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdministeredAccount"];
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
  grantFederationRole: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["FederationRoleGrant"];
      };
    };
    responses: {
      /** @description The account after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdministeredAccount"];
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
  removeFederationRole: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
        /** @description The role to remove. An unknown role gets 404. */
        role: components["schemas"]["FederationRole"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The account after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdministeredAccount"];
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
  reactivateAccount: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The account's ID, not its person's. */
        accountId: components["parameters"]["AccountId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The account after the change. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdministeredAccount"];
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
  listAdminGuardianRequests: {
    parameters: {
      query?: {
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description The requests waiting for an Administrator, or those the family can approve. */
        group?: "administrator" | "family";
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The guardian requests the caller can decide. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdminGuardianRequestList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getAdminTasks: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The waiting task counts. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AdminTasks"];
        };
      };
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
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
      /** @description Mock sign-in only (local and, until slice 0c, staging). Sets the HttpOnly session cookie. */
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
      /** @description Mock sign-in only (local and, until slice 0c, staging). LocalKeys */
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
      /** @description Mock sign-in only (local and, until slice 0c, staging). LocalPersonas */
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
  revokeClaimInvitation: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The invitation's ID. */
        invitationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Revoked. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  previewClaimInvitation: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["ClaimInvitationToken"];
      };
    };
    responses: {
      /** @description The invitation can be used. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ClaimInvitationPreview"];
        };
      };
      400: components["responses"]["BadRequest"];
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
  listClubs: {
    parameters: {
      query?: {
        /** @description Two-letter country code (ISO 3166-1 alpha-2). */
        country?: string;
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Also list clubs that the federation has not approved yet. */
        includePending?: boolean;
        /** @description Maximum items in one page. */
        limit?: components["parameters"]["Limit"];
        /** @description Text to find in the club's name, ignoring case and accents. */
        q?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of clubs. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "items": [
           *         {
           *           "id": "0193a5c0-0000-7000-8000-000000001014",
           *           "name": "Gladiator Turku Judo-Samboseura",
           *           "country": "FI",
           *           "status": "approved"
           *         },
           *         {
           *           "id": "0193a5c0-0000-7000-8000-000000001019",
           *           "name": "Heinolan Judo",
           *           "country": "FI",
           *           "status": "approved"
           *         }
           *       ],
           *       "nextCursor": "WyJjbHVicyIsImhlbHNpbmdpbiBqdWRvc3BvcnQiLCIwMTkzYTVjMC0wMDAwLTcwMDAtODAwMC0wMDAwMDAwMDEwMjAiLDE3OTUzMzQ0MDAwMDBd"
           *     }
           */
          "application/json": components["schemas"]["ClubList"];
        };
      };
      400: components["responses"]["BadQuery"];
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
        /** @description Only competitions in this part of Finland. */
        area?: components["schemas"]["Area"];
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Only competitions of this level. */
        level?: components["schemas"]["CompetitionLevel"];
        /** @description Maximum items in one page. */
        limit?: components["parameters"]["Limit"];
        /** @description Only competitions whose dates overlap this month, as YYYY-MM. */
        month?: string;
        /** @description Text to find in the name or the city, ignoring case and accents. */
        q?: string;
        /** @description Which competitions to list. */
        when?: "upcoming" | "past";
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A page of competitions. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "items": [
           *         {
           *           "id": "0193a5c0-0000-7000-8000-000000000202",
           *           "slug": "tampereen-talvijudo-2026",
           *           "name": "Tampereen Talvijudo 2026",
           *           "status": "published",
           *           "level": "SC",
           *           "area": "west",
           *           "city": "Tampere",
           *           "startsOn": "2026-12-12",
           *           "endsOn": "2026-12-12",
           *           "registrationState": "open",
           *           "registrationOpensAt": null,
           *           "registrationClosesAt": "2026-12-01T21:59:00.000Z"
           *         },
           *         {
           *           "id": "0193a5c0-0000-7000-8000-000000000203",
           *           "slug": "rovaniemen-joulujudo-2026",
           *           "name": "Rovaniemen Joulujudo 2026",
           *           "status": "cancelled",
           *           "level": "Muu",
           *           "area": "north",
           *           "city": "Rovaniemi",
           *           "startsOn": "2026-12-19",
           *           "endsOn": "2026-12-19",
           *           "registrationState": "closed",
           *           "registrationOpensAt": null,
           *           "registrationClosesAt": null
           *         }
           *       ],
           *       "nextCursor": "WyJ1cGNvbWluZyIsIjIwMjYtMTItMTkiLCJSb3ZhbmllbWVuIEpvdWx1anVkbyAyMDI2IiwiMDE5M2E1YzAtMDAwMC03MDAwLTgwMDAtMDAwMDAwMDAwMjAzIiwxNzk1MzM0NDAwMDAwXQ"
           *     }
           */
          "application/json": components["schemas"]["CompetitionList"];
        };
      };
      400: components["responses"]["BadQuery"];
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
  getClubMedals: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The medal table. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "clubs": [
           *         {
           *           "rank": 1,
           *           "name": "Chikara, H:ki",
           *           "gold": 1,
           *           "silver": 1,
           *           "bronze": 0
           *         },
           *         {
           *           "rank": 1,
           *           "name": "JS Sakura, Kuopio",
           *           "gold": 1,
           *           "silver": 1,
           *           "bronze": 0
           *         },
           *         {
           *           "rank": 3,
           *           "name": "Lahden JS",
           *           "gold": 1,
           *           "silver": 0,
           *           "bronze": 1
           *         }
           *       ]
           *     }
           */
          "application/json": components["schemas"]["ClubMedalTable"];
        };
      };
      400: components["responses"]["BadCredentials"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        flag?: components["schemas"]["EntryFlag"];
        /** @description Maximum items in one page. */
        limit?: components["parameters"]["Limit"];
        status?: components["schemas"]["EntryStatus"];
      };
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
  moveEntries: {
    parameters: {
      query?: {
        /**
         * @description Validate and report warnings and the outcome without saving anything (conventions §6).
         *     A dry-run result is not a promise; warnings are evaluated again on the real request.
         */
        dryRun?: components["parameters"]["DryRun"];
      };
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EntryMove"];
      };
    };
    responses: {
      /** @description Moved, or in a dry run what the move would do. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EntryMoveResult"];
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
  replaceExtraFields: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The competition's ID, not its slug. */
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
  getJudoShiaiExportState: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The state. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["JudoShiaiExportState"];
        };
      };
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  exportJudoShiaiFile: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The file. */
      200: {
        headers: {
          /** @description `attachment` with the file name `judoshiai-<slug>.csv`. */
          "Content-Disposition"?: string;
          [name: string]: unknown;
        };
        content: {
          "text/csv": string;
        };
      };
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Maximum items in one page. */
        limit?: components["parameters"]["Limit"];
        personId?: components["schemas"]["Uuid"];
      };
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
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
  listCompetitionResults: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The results. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "publishedAt": "2026-11-22T08:00:00.000Z",
           *       "classes": [
           *         {
           *           "key": "t13-40",
           *           "name": "T13-40",
           *           "category": {
           *             "code": "T13",
           *             "name": {
           *               "fi": "U13 tytöt",
           *               "en": "U13 girls"
           *             }
           *           },
           *           "weightClass": "-40",
           *           "status": "finished",
           *           "competitorCount": 2,
           *           "competitors": [
           *             {
           *               "ref": "c1",
           *               "name": "Eeva Tervaoja",
           *               "club": "Chikara, H:ki",
           *               "publicPageId": "0193a5c0-0000-7000-8000-000000100751"
           *             },
           *             {
           *               "ref": "c2",
           *               "name": "Lotta Vesakoski",
           *               "club": "Judo-Kan, Espoo",
           *               "publicPageId": "0193a5c0-0000-7000-8000-000000100759"
           *             }
           *           ],
           *           "placements": [
           *             {
           *               "position": 1,
           *               "ref": "c1"
           *             },
           *             {
           *               "position": 2,
           *               "ref": "c2"
           *             }
           *           ]
           *         }
           *       ]
           *     }
           */
          "application/json": components["schemas"]["CompetitionResults"];
        };
      };
      400: components["responses"]["BadCredentials"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listResultsUploads: {
    parameters: {
      query?: {
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Maximum items in one page. */
        limit?: components["parameters"]["Limit"];
      };
      header?: never;
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The uploads. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ResultsUploadList"];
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
  uploadResults: {
    parameters: {
      query?: {
        /**
         * @description Validate and report warnings and the outcome without saving anything (conventions §6).
         *     A dry-run result is not a promise; warnings are evaluated again on the real request.
         */
        dryRun?: components["parameters"]["DryRun"];
      };
      header?: {
        /** @description The `version` of the shown results that these replace. Required without `dryRun`. */
        "If-Match"?: string;
      };
      path: {
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "multipart/form-data": {
          /** @description One part for each code. Ignored in a dry run. */
          acceptedWarnings?: components["schemas"]["ResultsWarningCode"][];
          /**
           * @description Each once, with its own file name: `info.json`, `categories.json`,
           *     `competitors.json`, `results.json` and `matches.json`. No other files.
           */
          files: string[];
        };
      };
    };
    responses: {
      /** @description Checked only, or these results are shown already. Nothing has changed. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ResultsUploadOutcome"];
        };
      };
      /** @description Published. There is no `Location`; the upload is the first of `listResultsUploads`. */
      201: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ResultsUploadOutcome"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      409: components["responses"]["Conflict"];
      412: components["responses"]["PreconditionFailed"];
      415: components["responses"]["UnsupportedMediaType"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getClassResults: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The `key` of a class in `listCompetitionResults`. */
        classKey: string;
        /** @description The competition's ID, not its slug. */
        competitionId: components["parameters"]["CompetitionId"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The class. */
      200: {
        headers: {
          /** @description Always `noindex`. */
          "X-Robots-Tag"?: "noindex";
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "key": "t15-36",
           *       "name": "T15-36",
           *       "category": {
           *         "code": "T15",
           *         "name": {
           *           "fi": "U15 tytöt",
           *           "en": "U15 girls"
           *         }
           *       },
           *       "weightClass": "-36",
           *       "status": "finished",
           *       "updatedAt": "2026-11-22T08:00:00.000Z",
           *       "competitors": [
           *         {
           *           "ref": "c1",
           *           "name": "Oona Vuorensola",
           *           "club": "Lahden JS",
           *           "publicPageId": "0193a5c0-0000-7000-8000-000000100739"
           *         },
           *         {
           *           "ref": "c2",
           *           "name": "Vilma Kaislaranta",
           *           "club": "Joen Yawara, Joensuu",
           *           "publicPageId": "0193a5c0-0000-7000-8000-000000100745"
           *         },
           *         {
           *           "ref": "c3",
           *           "name": "Enni Kuusimäki",
           *           "club": "Hämeenlinnan JS",
           *           "publicPageId": "0193a5c0-0000-7000-8000-000000100748"
           *         },
           *         {
           *           "ref": "c4",
           *           "name": "Unna Koivuranta",
           *           "club": "Jyväskylä Jigotai",
           *           "publicPageId": "0193a5c0-0000-7000-8000-000000100742"
           *         }
           *       ],
           *       "placements": [
           *         {
           *           "position": 1,
           *           "ref": "c1"
           *         },
           *         {
           *           "position": 2,
           *           "ref": "c2"
           *         },
           *         {
           *           "position": 3,
           *           "ref": "c3"
           *         },
           *         {
           *           "position": 4,
           *           "ref": "c4"
           *         }
           *       ],
           *       "matches": [
           *         {
           *           "number": 1,
           *           "status": "finished",
           *           "blue": "c4",
           *           "white": "c1",
           *           "isBye": false,
           *           "winner": "white",
           *           "winningScore": "ippon",
           *           "otherReason": null,
           *           "goldenScore": false,
           *           "durationSeconds": 48,
           *           "score": {
           *             "blue": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 0,
           *               "hansokuMake": false
           *             },
           *             "white": {
           *               "ippon": 1,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 0,
           *               "hansokuMake": false
           *             }
           *           }
           *         },
           *         {
           *           "number": 2,
           *           "status": "finished",
           *           "blue": "c3",
           *           "white": "c2",
           *           "isBye": false,
           *           "winner": "white",
           *           "winningScore": "waza_ari",
           *           "otherReason": null,
           *           "goldenScore": false,
           *           "durationSeconds": 180,
           *           "score": {
           *             "blue": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 0,
           *               "hansokuMake": false
           *             },
           *             "white": {
           *               "ippon": 0,
           *               "wazaAri": 1,
           *               "yuko": 0,
           *               "shido": 0,
           *               "hansokuMake": false
           *             }
           *           }
           *         },
           *         {
           *           "number": 3,
           *           "status": "finished",
           *           "blue": "c2",
           *           "white": "c1",
           *           "isBye": false,
           *           "winner": "white",
           *           "winningScore": "other",
           *           "otherReason": "decision",
           *           "goldenScore": true,
           *           "durationSeconds": 60,
           *           "score": {
           *             "blue": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 0,
           *               "hansokuMake": false
           *             },
           *             "white": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 0,
           *               "hansokuMake": false
           *             }
           *           }
           *         },
           *         {
           *           "number": 4,
           *           "status": "finished",
           *           "blue": "c3",
           *           "white": "c4",
           *           "isBye": false,
           *           "winner": "blue",
           *           "winningScore": "yuko",
           *           "otherReason": null,
           *           "goldenScore": false,
           *           "durationSeconds": 180,
           *           "score": {
           *             "blue": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 1,
           *               "shido": 0,
           *               "hansokuMake": false
           *             },
           *             "white": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 1,
           *               "hansokuMake": false
           *             }
           *           }
           *         },
           *         {
           *           "number": 5,
           *           "status": "finished",
           *           "blue": "c3",
           *           "white": "c1",
           *           "isBye": false,
           *           "winner": "white",
           *           "winningScore": "ippon",
           *           "otherReason": null,
           *           "goldenScore": false,
           *           "durationSeconds": 133,
           *           "score": {
           *             "blue": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 1,
           *               "hansokuMake": false
           *             },
           *             "white": {
           *               "ippon": 1,
           *               "wazaAri": 0,
           *               "yuko": 0,
           *               "shido": 0,
           *               "hansokuMake": false
           *             }
           *           }
           *         },
           *         {
           *           "number": 6,
           *           "status": "finished",
           *           "blue": "c2",
           *           "white": "c4",
           *           "isBye": false,
           *           "winner": "blue",
           *           "winningScore": "waza_ari",
           *           "otherReason": null,
           *           "goldenScore": false,
           *           "durationSeconds": 180,
           *           "score": {
           *             "blue": {
           *               "ippon": 0,
           *               "wazaAri": 1,
           *               "yuko": 1,
           *               "shido": 0,
           *               "hansokuMake": false
           *             },
           *             "white": {
           *               "ippon": 0,
           *               "wazaAri": 0,
           *               "yuko": 1,
           *               "shido": 1,
           *               "hansokuMake": false
           *             }
           *           }
           *         }
           *       ],
           *       "structure": {
           *         "kind": "pool",
           *         "pools": [
           *           {
           *             "name": "A",
           *             "matches": [
           *               1,
           *               2,
           *               3,
           *               4,
           *               5,
           *               6
           *             ],
           *             "rows": [
           *               {
           *                 "ref": "c1",
           *                 "wins": 3,
           *                 "points": 200,
           *                 "rank": 1,
           *                 "withdrew": false
           *               },
           *               {
           *                 "ref": "c2",
           *                 "wins": 2,
           *                 "points": 20,
           *                 "rank": 2,
           *                 "withdrew": false
           *               },
           *               {
           *                 "ref": "c3",
           *                 "wins": 1,
           *                 "points": 1,
           *                 "rank": 3,
           *                 "withdrew": false
           *               },
           *               {
           *                 "ref": "c4",
           *                 "wins": 0,
           *                 "points": 0,
           *                 "rank": 4,
           *                 "withdrew": false
           *               }
           *             ]
           *           }
           *         ]
           *       }
           *     }
           */
          "application/json": components["schemas"]["ClassResults"];
        };
      };
      400: components["responses"]["BadCredentials"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID, not its slug. */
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
        /** @description The competition's ID or its slug. */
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
          /**
           * @example {
           *       "id": "0193a5c0-0000-7000-8000-000000000202",
           *       "slug": "tampereen-talvijudo-2026",
           *       "name": "Tampereen Talvijudo 2026",
           *       "status": "published",
           *       "level": "SC",
           *       "area": "west",
           *       "venueName": "Hervannan liikuntahalli",
           *       "streetAddress": null,
           *       "city": "Tampere",
           *       "startsOn": "2026-12-12",
           *       "endsOn": "2026-12-12",
           *       "registrationState": "open",
           *       "registrationOpensAt": null,
           *       "registrationClosesAt": "2026-12-01T21:59:00.000Z",
           *       "changesAllowedUntil": "2026-12-05T21:59:00.000Z",
           *       "registeredCount": 231,
           *       "maxEntries": 250,
           *       "referees": null,
           *       "tatamiCount": 4,
           *       "weighIn": {
           *         "fi": "pe 11.12.2026 klo 18.00–20.00 ja la 12.12.2026 klo 7.30–8.30",
           *         "en": "Fri 11.12.2026 18:00–20:00 and Sat 12.12.2026 7:30–8:30"
           *       },
           *       "entryFee": {
           *         "fi": "35 € kilpailijalta",
           *         "en": "35 € per competitor"
           *       },
           *       "paymentInstructions": {
           *         "fi": "Tilisiirto: Tampereen Judo, tili FI00 0000 0000 0000 00 (esimerkki), viite: kilpailijan nimi. Maksa viimeistään 1.12.2026.",
           *         "en": "Bank transfer to Tampereen Judo, account FI00 0000 0000 0000 00 (example), reference: competitor's name. Pay by 1.12.2026."
           *       },
           *       "cancellationReason": null,
           *       "previousEdition": null,
           *       "tabs": [
           *         "overview",
           *         "competitors",
           *         "registration"
           *       ]
           *     }
           */
          "application/json": components["schemas"]["CompetitionOverview"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      400: components["responses"]["BadCredentials"];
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
        /** @description The competition's ID or its slug. */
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
          /**
           * @example {
           *       "items": [
           *         {
           *           "id": "0193a5c0-0000-7000-8000-000000040201",
           *           "entryType": "individual",
           *           "code": "M",
           *           "name": {
           *             "fi": "Miehet",
           *             "en": "Men"
           *           },
           *           "minAge": 18,
           *           "maxAge": null,
           *           "gender": "men",
           *           "weightClasses": [
           *             "-60",
           *             "-66",
           *             "-73",
           *             "-81",
           *             "-90",
           *             "-100",
           *             "+100"
           *           ],
           *           "registeredCount": 22,
           *           "maxEntries": null
           *         },
           *         {
           *           "id": "0193a5c0-0000-7000-8000-000000040202",
           *           "entryType": "individual",
           *           "code": "M21",
           *           "name": {
           *             "fi": "U21 miehet",
           *             "en": "U21 men"
           *           },
           *           "minAge": 18,
           *           "maxAge": 21,
           *           "gender": "men",
           *           "weightClasses": [
           *             "-55",
           *             "-60",
           *             "-66",
           *             "-73",
           *             "-81",
           *             "-90",
           *             "+90"
           *           ],
           *           "registeredCount": 18,
           *           "maxEntries": null
           *         }
           *       ],
           *       "nextCursor": null
           *     }
           */
          "application/json": components["schemas"]["CategoryList"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      400: components["responses"]["BadCredentials"];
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
        /** @description The competition's ID or its slug. */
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
        /** @description The competition's ID or its slug. */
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
          /**
           * @example {
           *       "registeredCount": 231,
           *       "waitlistedCount": 0,
           *       "categories": [
           *         {
           *           "categoryId": "0193a5c0-0000-7000-8000-000000040201",
           *           "entryType": "individual",
           *           "code": "M",
           *           "name": {
           *             "fi": "Miehet",
           *             "en": "Men"
           *           },
           *           "registeredCount": 22,
           *           "waitlistedCount": 0,
           *           "weightClasses": [
           *             {
           *               "weightClass": "-60",
           *               "competitors": [
           *                 {
           *                   "participants": [
           *                     {
           *                       "firstName": "Iivari",
           *                       "lastName": "Haapakoski",
           *                       "nationality": "FIN",
           *                       "grade": "kyu2",
           *                       "birthYear": 1993,
           *                       "club": {
           *                         "id": "0193a5c0-0000-7000-8000-000000001060",
           *                         "name": "Kouvolan JS"
           *                       },
           *                       "publicPageId": "0193a5c0-0000-7000-8000-000000100180"
           *                     }
           *                   ]
           *                 },
           *                 {
           *                   "participants": [
           *                     {
           *                       "firstName": "Rasmus",
           *                       "lastName": "Hallamaa",
           *                       "nationality": "FIN",
           *                       "grade": "dan2",
           *                       "birthYear": 1994,
           *                       "club": {
           *                         "id": "0193a5c0-0000-7000-8000-000000001039",
           *                         "name": "Jyväskylä Jigotai"
           *                       },
           *                       "publicPageId": "0193a5c0-0000-7000-8000-000000100166"
           *                     }
           *                   ]
           *                 }
           *               ]
           *             }
           *           ]
           *         }
           *       ]
           *     }
           */
          "application/json": components["schemas"]["PublicCompetitorList"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      400: components["responses"]["BadCredentials"];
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
        /** @description The competition's ID or its slug. */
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
          /**
           * @example {
           *       "competitionId": "0193a5c0-0000-7000-8000-000000000201",
           *       "competitionName": "Lahden Marraskuun Judo 2026",
           *       "layout": "grid",
           *       "streams": [
           *         {
           *           "tatamiNumber": 1,
           *           "provider": "youtube",
           *           "embedUrl": "https://www.youtube-nocookie.com/embed/P2Rsiwl2RYE"
           *         }
           *       ],
           *       "blocks": []
           *     }
           */
          "application/json": components["schemas"]["CompetitionVideo"];
        };
      };
      308: components["responses"]["CompetitionRedirect"];
      400: components["responses"]["BadCredentials"];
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
        /** @description The competition's ID or its slug. */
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
  searchCompetitions: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["CompetitionSearch"];
      };
    };
    responses: {
      /** @description The competitions found. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["CompetitionSearchResult"];
        };
      };
      400: components["responses"]["BadRequest"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getCompetitorPage: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person's ID, from a search result or a `publicPageId`. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The page. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "firstName": "Aino",
           *       "lastName": "Koskinen",
           *       "avatar": null,
           *       "avatarBelt": null,
           *       "clubs": [
           *         {
           *           "id": "0193a5c0-0000-7000-8000-000000001109",
           *           "name": "Seinäjoen JS"
           *         }
           *       ],
           *       "summary": {
           *         "competitions": 7,
           *         "firstPlaces": 2,
           *         "secondPlaces": 2,
           *         "thirdPlaces": 2,
           *         "winsByScore": {
           *           "ippon": 9,
           *           "wazaAri": 7,
           *           "yuko": 0,
           *           "other": 1,
           *           "notAvailable": 0
           *         }
           *       },
           *       "history": [
           *         {
           *           "date": "2026-10-17",
           *           "competition": {
           *             "id": "0193a5c0-0000-7000-8000-000000000207",
           *             "slug": "savon-judo-2026",
           *             "name": "Savon Judo 2026"
           *           },
           *           "category": {
           *             "code": "T18",
           *             "name": {
           *               "fi": "U18 tytöt",
           *               "en": "U18 girls"
           *             }
           *           },
           *           "weightClass": "-57",
           *           "classKey": "t18-57",
           *           "club": "Seinäjoen JS",
           *           "placement": 1
           *         },
           *         {
           *           "date": "2026-03-14",
           *           "competition": {
           *             "id": "0193a5c0-0000-7000-8000-000000000211",
           *             "slug": "espoon-kevatjudo-2026",
           *             "name": "Espoon Kevätjudo 2026"
           *           },
           *           "category": {
           *             "code": "T18",
           *             "name": {
           *               "fi": "U18 tytöt",
           *               "en": "U18 girls"
           *             }
           *           },
           *           "weightClass": "-52",
           *           "classKey": "t18-52",
           *           "club": "Seinäjoen JS",
           *           "placement": 3
           *         }
           *       ]
           *     }
           */
          "application/json": components["schemas"]["CompetitorPage"];
        };
      };
      400: components["responses"]["BadCredentials"];
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  searchCompetitors: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        /**
         * @example {
         *       "q": "koskinen"
         *     }
         */
        "application/json": components["schemas"]["CompetitorSearch"];
      };
    };
    responses: {
      /** @description The people found. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "items": [
           *         {
           *           "personId": "0193a5c0-0000-7000-8000-000000004004",
           *           "firstName": "Aino",
           *           "lastName": "Koskinen",
           *           "avatar": null,
           *           "avatarBelt": null,
           *           "clubs": [
           *             {
           *               "id": "0193a5c0-0000-7000-8000-000000001109",
           *               "name": "Seinäjoen JS"
           *             }
           *           ]
           *         }
           *       ],
           *       "hasMore": false
           *     }
           */
          "application/json": components["schemas"]["CompetitorSearchResult"];
        };
      };
      400: components["responses"]["BadBody"];
      401: components["responses"]["Unauthorized"];
      413: components["responses"]["PayloadTooLarge"];
      415: components["responses"]["UnsupportedMediaType"];
      /**
       * @description The body is not a search. Codes:
       *
       *     - `validation_failed`: the body is missing, is not an object or is empty, or `q` is not
       *       usable. For `q`, `errors` points to `/q` with the code `required`, `invalid_value`,
       *       `too_short` or `too_long`.
       *     - `unknown_field`: the body has another field than `q`.
       */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/problem+json": components["schemas"]["Problem"];
        };
      };
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  approveDelegationRequest: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The ID of the link or the request. */
        delegationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: {
      content: {
        "application/json": components["schemas"]["VerificationCheck"];
      };
    };
    responses: {
      /** @description Approved. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DelegationState"];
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
  rejectDelegationRequest: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The ID of the link or the request. */
        delegationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Rejected. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DelegationState"];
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
  revokeDelegation: {
    parameters: {
      query?: never;
      header: {
        /** @description The `ETag` of the version being changed. A stale value gets 412 (conventions §7, BR-API-004). */
        "If-Match": components["parameters"]["IfMatch"];
      };
      path: {
        /** @description The ID of the link or the request. */
        delegationId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Ended. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DelegationState"];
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
  getHealth: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The API runs and its database answers. No body. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: components["responses"]["BadCredentials"];
      401: components["responses"]["Unauthorized"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listManagedCompetitions: {
    parameters: {
      query?: {
        area?: components["schemas"]["Area"];
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        level?: components["schemas"]["CompetitionLevel"];
        /** @description Maximum items in one page. */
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
        /** @description The competition's ID, not its slug. */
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
  listDelegationRequestsToDecide: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The requests. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["DelegationRequestsToDecide"];
        };
      };
      401: components["responses"]["Unauthorized"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listMyEntries: {
    parameters: {
      query?: {
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Maximum items in one page. */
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
  listMyPeople: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The caller's people. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["MyPeople"];
        };
      };
      401: components["responses"]["Unauthorized"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  addChild: {
    parameters: {
      query?: never;
      header: {
        /**
         * @description Client-generated UUID, required (400 `malformed_request` without it or when it is not a
         *     UUID). A repeat with the same key and body within 24 hours changes nothing and gives the
         *     same outcome for the same record (BR-API-005). A failed request is not remembered.
         */
        "Idempotency-Key": components["schemas"]["Uuid"];
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["NewChild"];
      };
    };
    responses: {
      /** @description The child was added, or a guardian request was made. `outcome` tells which. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AddChildResult"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      409: components["responses"]["Conflict"];
      413: components["responses"]["PayloadTooLarge"];
      415: components["responses"]["UnsupportedMediaType"];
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
  getApiDescription: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The description. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          /**
           * @example {
           *       "openapi": "3.1.0",
           *       "info": {
           *         "title": "Judokisa API",
           *         "version": "1.0.0-draft"
           *       },
           *       "paths": {
           *         "/clubs": {
           *           "get": {
           *             "operationId": "listClubs",
           *             "summary": "List and search clubs",
           *             "responses": {
           *               "200": {
           *                 "description": "The clubs."
           *               }
           *             }
           *           }
           *         }
           *       }
           *     }
           */
          "application/json": components["schemas"]["ApiDescription"];
        };
      };
      400: components["responses"]["BadCredentials"];
      401: components["responses"]["Unauthorized"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getPerson: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person's ID. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The person. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Person"];
        };
      };
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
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
        /** @description The person's ID. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["PersonPatch"];
      };
    };
    responses: {
      /** @description Saved. The person as the caller now sees them. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Person"];
        };
      };
      /**
       * @description Saved, and the caller can no longer see the person: a guardian entered a missing date of
       *     birth that makes the person 18 or older.
       */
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
      412: components["responses"]["PreconditionFailed"];
      413: components["responses"]["PayloadTooLarge"];
      415: components["responses"]["UnsupportedMediaType"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  createClaimInvitation: {
    parameters: {
      query?: never;
      header: {
        /**
         * @description Client-generated UUID, required (400 `malformed_request` without it or when it is not a
         *     UUID). A repeat with the same key and body within 24 hours changes nothing and gives the
         *     same outcome for the same record (BR-API-005). A failed request is not remembered.
         */
        "Idempotency-Key": components["schemas"]["Uuid"];
      };
      path: {
        /** @description The person who gets their own login. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["NewClaimInvitation"];
      };
    };
    responses: {
      /** @description The pending invitation. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["ClaimInvitation"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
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
  listPersonDelegations: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person whose delegations are listed. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Who can act for the person. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["PersonDelegations"];
        };
      };
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getCompetitorRecord: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The record. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["CompetitorRecord"];
        };
      };
      401: components["responses"]["Unauthorized"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  getUser: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description The person's ID, also of one without an account. */
        personId: components["schemas"]["Uuid"];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The person. */
      200: {
        headers: {
          ETag: components["headers"]["ETag"];
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["UserPage"];
        };
      };
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      404: components["responses"]["NotFound"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
  listUserHistory: {
    parameters: {
      query?: {
        /** @description The `nextCursor` of the previous page. Expires after 24 hours. */
        cursor?: components["parameters"]["Cursor"];
        /** @description Maximum items in one page. */
        limit?: components["parameters"]["Limit"];
      };
      header?: never;
      path: {
        /** @description The person's ID. */
        personId: components["schemas"]["Uuid"];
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
          "application/json": components["schemas"]["UserHistory"];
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
  searchUsers: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["UserSearch"];
      };
    };
    responses: {
      /** @description Matching people. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["UserSearchList"];
        };
      };
      400: components["responses"]["BadRequest"];
      401: components["responses"]["Unauthorized"];
      403: components["responses"]["Forbidden"];
      422: components["responses"]["UnprocessableContent"];
      429: components["responses"]["TooManyRequests"];
      500: components["responses"]["InternalError"];
      503: components["responses"]["ServiceUnavailable"];
    };
  };
}
