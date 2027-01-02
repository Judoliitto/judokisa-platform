import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignRights, STAFF_ROLES } from "./staff.ts";

describe("who assigns staff (BR-CMP-024)", () => {
  it("Administrators and Commission assign every role and the primary contact", () => {
    for (const role of ["administrator", "commission"]) {
      assert.deepEqual(assignRights([role], []), { roles: STAFF_ROLES, primary: true });
    }
  });

  it("a Competition Manager assigns the other three roles, not the primary contact", () => {
    const rights = assignRights([], ["competition_manager"]);
    assert.equal(rights.primary, false);
    assert.deepEqual(rights.roles, [
      "competition_responsible",
      "judoshiai_operator",
      "video_operator",
    ]);
  });

  it("others, Competition Organizers included, assign nothing", () => {
    assert.deepEqual(assignRights(["competition_organizer"], ["video_operator"]), {
      roles: [],
      primary: false,
    });
  });
});
