import { type RouteConfig, index, route } from "@react-router/dev/routes";

// Every page sits under the optional language segment: "/" is Finnish, "/en" English.
export default [
  route(":lang?", "routes/locale.tsx", [
    index("routes/home.tsx"),
    route("kirjaudu", "routes/sign-in.tsx"),
    // First-time profile after "Sign in with another email" (F3, features/identity-accounts.md §5).
    route("tervetuloa", "routes/welcome.tsx"),
    // A missing date of birth, asked right after sign-in (BR-ID-023, AC-ID-011).
    route("syntymaaika", "routes/date-of-birth.tsx"),
    // The competition page and its tabs (features/competitions.md §5, BR-CMP-005): the
    // overview, the competitors (#348) and the video page (#43).
    route("kilpailut/:slug", "routes/competition.tsx", [
      index("routes/competition-overview.tsx"),
      route("kilpailijat", "routes/competition-competitors.tsx"),
      route("video", "routes/competition-video.tsx"),
      route("tulokset", "routes/competition-results.tsx"),
      route("ilmoittautuminen", "routes/competition-registration.tsx"),
    ]),
    // The results of one class (features/results-interface.md §5), outside the competition
    // page's header and tabs.
    route("kilpailut/:slug/tulokset/:classKey", "routes/class-results.tsx"),
    // A competitor's public page (features/competitor-record.md §5).
    route("kilpailijat/:personId", "routes/competitor.tsx"),
    route("seurat", "routes/clubs.tsx"),
    // The API's documentation (features/open-api.md §5), linked from the footer.
    route("api-docs", "routes/api-docs.tsx"),
    // Search and the personal home, the bottom bar's Haku and Omat (design-system.md §5.3).
    route("haku", "routes/search.tsx"),
    route("omat", "routes/omat.tsx"),
    // A profile: the user's own, or a person they act for (features/identity-accounts.md §5).
    route("omat/tiedot", "routes/profile.tsx", { id: "own-profile" }),
    // The persons the user acts for, and their own guardian requests (features/delegations.md §5).
    route("omat/henkilot", "routes/my-people.tsx"),
    // Add a child; with a competition's slug, returns to its registration.
    route("omat/henkilot/lisaa/:competition?", "routes/add-child.tsx"),
    route("omat/henkilot/:personId", "routes/profile.tsx"),
    // Who can act for the user, or for a child (ux-brief.md F6).
    route("omat/kuka-voi-toimia", "routes/who-can-act.tsx", { id: "own-who-can-act" }),
    route("omat/henkilot/:personId/kuka-voi-toimia", "routes/who-can-act.tsx"),
    // The private competitor record, the user's own or of a person they act for
    // (features/competitor-record.md §5).
    route("omat/historia", "routes/record.tsx", { id: "own-record" }),
    route("omat/henkilot/:personId/historia", "routes/record.tsx"),
    // The page of an own-login invitation's link, /kutsu#<token> (features/identity-accounts.md §5).
    route("kutsu", "routes/claim-invitation.tsx"),
    // The user's own and their children's entries (ux-brief.md F4).
    route("omat/ilmoittautumiset", "routes/my-registrations.tsx"),
    route("omat/ilmoittautumiset/:entryId", "routes/change-registration.tsx"),
    // Management pages of the competitions the user may manage (ux-brief.md F8).
    route("hallinta/kilpailut", "routes/my-competitions.tsx"),
    route("hallinta/kilpailut/uusi", "routes/create-competition.tsx"),
    route("hallinta/kilpailut/:competitionId", "routes/manage-competition.tsx", [
      index("routes/manage-settings.tsx"),
      route("sarjat", "routes/manage-categories.tsx"),
      route("lisakentat", "routes/manage-extra-fields.tsx"),
      route("kilpailijat", "routes/manage-competitors.tsx"),
      route("henkilosto", "routes/manage-staff.tsx"),
      route("video", "routes/manage-video.tsx"),
      // Publishing the results (features/results-interface.md §5).
      route("tulokset", "routes/manage-results.tsx"),
      route("tulokset/asetukset", "routes/manage-results-checklist.tsx"),
    ]),
    // The administration and its tabs (features/admin-tasks.md §5).
    route("yllapito", "routes/admin-users.tsx"),
    route("yllapito/pyynnot", "routes/admin-requests.tsx"),
    route("yllapito/henkilot/:personId", "routes/admin-person.tsx"),
    // Component catalogue, local and preview only (design-system.md §5.1, BR-UI-010).
    route("_dev/ui", "routes/dev-ui.tsx"),
    route("_dev/ui/yllapito", "routes/dev-ui-admin.tsx"),
    // Any other address. As a route, so that the error page knows the site's settings.
    route("*", "routes/not-found.tsx"),
  ]),
] satisfies RouteConfig;
