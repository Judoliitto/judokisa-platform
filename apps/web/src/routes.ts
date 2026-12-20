import { type RouteConfig, index, route } from "@react-router/dev/routes";

// Every page sits under the optional language segment: "/" is Finnish, "/en" English.
export default [
  route(":lang?", "routes/locale.tsx", [
    index("routes/home.tsx"),
    route("kirjaudu", "routes/sign-in.tsx"),
    // The competition page and its tabs (features/competitions.md §5, BR-CMP-005): the
    // overview, and the video page (#43).
    route("kilpailut/:slug", "routes/competition.tsx", [
      index("routes/competition-overview.tsx"),
      route("video", "routes/competition-video.tsx"),
    ]),
    route("seurat", "routes/clubs.tsx"),
    // Component catalogue, local and preview only (design-system.md §5.1, BR-UI-010).
    route("_dev/ui", "routes/dev-ui.tsx"),
  ]),
] satisfies RouteConfig;
