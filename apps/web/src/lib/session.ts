import { createContext } from "react";
import type { components } from "@judokisa/api-client";

export interface Session {
  accessToken: string;
  account: components["schemas"]["MyAccount"];
}

export const SessionContext = createContext<{
  session: Session | null;
  signedIn: (session: Session) => void;
} | null>(null);
