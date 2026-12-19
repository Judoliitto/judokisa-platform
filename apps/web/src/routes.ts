import { type RouteConfig, index, route } from "@react-router/dev/routes";

// Every page sits under the optional language segment: "/" is Finnish, "/en" English.
export default [
  route(":lang?", "routes/locale.tsx", [index("routes/home.tsx")]),
] satisfies RouteConfig;
