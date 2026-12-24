// Elsa Lehtinen is the child the "Add child" tests type in (sample-data.md §1): the seed has no
// record of her. A test that adds her removes her before and after, so that it can run again:
// a second "Add child" with the same name and date of birth would only ask to be her guardian.
import assert from "node:assert/strict";

export const ELSA = {
  firstName: "Elsa",
  lastName: "Lehtinen",
  name: "Elsa Lehtinen",
  dateOfBirth: "9.5.2019",
};

/** Fills the "Add child" form (features/delegations.md §5) with Elsa and sends it. */
export async function addElsa(page) {
  await page.getByLabel("Etunimi").fill(ELSA.firstName);
  await page.getByLabel("Sukunimi").fill(ELSA.lastName);
  await page.getByLabel("Syntymäaika (p.k.vvvv)").fill(ELSA.dateOfBirth);
  await page.getByRole("radio", { name: "Tyttö" }).check({ force: true });
  await page.getByLabel("Seura (valinnainen)").selectOption({ label: "Vantaan Jukara" });
  await page.getByRole("button", { name: "Tallenna lapsi" }).click();
}

/** Everything a test can have made of her. An entry must be withdrawn first, which frees its place. */
export async function removeElsa(db) {
  const { rows } = await db.query(
    "SELECT id FROM persons WHERE first_name = 'Elsa' AND last_name = 'Lehtinen' AND date_of_birth = '2019-05-09'",
  );
  for (const { id } of rows) {
    const entries = await db.query(
      `SELECT e.id, e.status FROM entries e
         JOIN entry_participants p ON p.entry_id = e.id WHERE p.person_id = $1`,
      [id],
    );
    for (const entry of entries.rows) {
      assert.equal(entry.status, "withdrawn", "an entry of the test's child is still open");
      await db.query("DELETE FROM entry_extra_values WHERE entry_id = $1", [entry.id]);
      await db.query("DELETE FROM entry_participants WHERE entry_id = $1", [entry.id]);
      await db.query("DELETE FROM entries WHERE id = $1", [entry.id]);
    }
    await db.query(
      `DELETE FROM local_identities WHERE id IN
         (SELECT local_subject FROM accounts WHERE person_id = $1)`,
      [id],
    );
    await db.query(
      "DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE person_id = $1)",
      [id],
    );
    await db.query("DELETE FROM accounts WHERE person_id = $1", [id]);
    await db.query(
      "DELETE FROM action_tokens WHERE id IN (SELECT token_id FROM claim_invitations WHERE person_id = $1)",
      [id],
    );
    await db.query("DELETE FROM claim_invitations WHERE person_id = $1", [id]);
    await db.query("DELETE FROM club_memberships WHERE person_id = $1", [id]);
    await db.query("DELETE FROM delegations WHERE subject_person_id = $1", [id]);
    await db.query("DELETE FROM persons WHERE id = $1", [id]);
  }
}
