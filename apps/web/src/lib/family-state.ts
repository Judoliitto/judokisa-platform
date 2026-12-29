// What "Add child" carried to this page (lib/add-child.ts), read once.
import { useContext, useState } from "react";
import { readFamilyState } from "./add-child";
import { SessionContext } from "./session";
import { useStateOnce } from "./state-once";

export function useFamilyState() {
  const accountId = useContext(SessionContext)?.session?.account.accountId ?? "";
  const carried = useStateOnce();
  const [state] = useState(() => readFamilyState(carried, accountId));
  return state;
}
