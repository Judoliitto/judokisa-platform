import { type RouteConfig, index, route } from "@react-router/dev/routes";

// Every page sits under the optional language segment: "/" is Finnish, "/en" English.
export default [
  route(":lang?", "routes/locale.tsx", [
    index("routes/home.tsx"),
    // Video page (#43). Moves under the competition page layout when it lands (#44).
    route("kilpailut/:slug/video", "routes/competition-video.tsx"),
    route("seurat", "routes/clubs.tsx"),
    // Component catalogue, local and preview only (design-system.md §5.1, BR-UI-010).
    route("_dev/ui", "routes/dev-ui.tsx"),
  ]),
] satisfies RouteConfig;
