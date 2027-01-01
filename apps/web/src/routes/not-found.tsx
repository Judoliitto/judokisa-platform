import { data } from "react-router";

/** An address that no other route has: root.tsx draws the error page. */
export function loader() {
  throw data(null, { status: 404 });
}

export default function NotFound() {
  return null;
}
