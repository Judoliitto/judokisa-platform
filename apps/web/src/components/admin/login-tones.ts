import type { StatusTone } from "@judokisa/ui";
import type { LoginStatus } from "../../lib/admin-users";

export const LOGIN_TONES: Record<LoginStatus, StatusTone> = {
  active: "success",
  deactivated: "warning",
  blacklisted: "error",
  none: "neutral",
};
