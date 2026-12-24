// What "Add child" carried to this page (lib/add-child.ts). Read once and then taken out of the
// history entry, so that a reload or a later Back doesn't say it again.
import { useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { readFamilyState } from "./add-child";
import { SessionContext } from "./session";

export function useFamilyState() {
  const accountId = useContext(SessionContext)?.session?.account.accountId ?? "";
  const location = useLocation();
  const navigate = useNavigate();
  const [state] = useState(() => readFamilyState(location.state, accountId));
  useEffect(() => {
    if (location.state === null) return;
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null, preventScrollReset: true },
    );
  }, [location, navigate]);
  return state;
}
