import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deadLink, inviteOutcome, revokeInvitationOutcome, tokenOf } from "./invitation.ts";

describe("own-login invitations", () => {
  it("reads the answers of createClaimInvitation", () => {
    assert.equal(inviteOutcome(201, undefined), "done");
    assert.equal(inviteOutcome(409, "email_in_use"), "inUse");
    assert.equal(inviteOutcome(409, "person_has_account"), "changed");
    assert.equal(inviteOutcome(422, "validation_failed", "required"), "required");
    assert.equal(inviteOutcome(422, "validation_failed", "too_long"), "tooLong");
    assert.equal(inviteOutcome(422, "validation_failed", "invalid_email"), "invalid");
    assert.equal(inviteOutcome(403, "forbidden"), "refused");
    assert.equal(inviteOutcome(404, "not_found"), "ended");
    assert.equal(inviteOutcome(429, undefined), "tooMany");
    assert.equal(inviteOutcome(409, "idempotency_key_reused"), "failed");
    assert.equal(inviteOutcome(500, undefined), "failed");
  });

  it("reads the answers of revokeClaimInvitation", () => {
    assert.equal(revokeInvitationOutcome(204), "done");
    assert.equal(revokeInvitationOutcome(409), "ended");
    assert.equal(revokeInvitationOutcome(404), "ended");
    assert.equal(revokeInvitationOutcome(500), "failed");
  });

  it("tells which refusals end the link", () => {
    assert.equal(deadLink(404, "not_found"), "notFound");
    assert.equal(deadLink(422, "validation_failed"), "notFound");
    assert.equal(deadLink(409, "invitation_expired"), "expired");
    assert.equal(deadLink(409, "invitation_used"), "used");
    assert.equal(deadLink(409, "invitation_revoked"), "revoked");
    assert.equal(deadLink(409, "person_has_account"), "hasAccount");
    assert.equal(deadLink(409, "email_in_use"), null);
    assert.equal(deadLink(429, undefined), null);
  });

  it("takes the token from after the #", () => {
    assert.equal(tokenOf("#abc_-1"), "abc_-1");
    assert.equal(tokenOf("#"), null);
    assert.equal(tokenOf(""), null);
  });
});
