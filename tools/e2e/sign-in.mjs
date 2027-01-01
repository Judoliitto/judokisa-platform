// Choosing who signs in on /kirjaudu. These people have accounts in the sample data but no
// sign-in shortcut, so they sign in with "Sign in with another email" (sample-data.md §1.1).
const emails = {
  "Heidi Laine": "heidi.laine@example.com",
  "Jari Mäkelä": "jari.makela@example.com",
  "Juha Räsänen": "juha.rasanen@example.com",
  "Petri Honkanen": "petri.honkanen@example.com",
  "Sami Vuorinen": "sami.vuorinen@example.com",
  "Ville Mattila": "ville.mattila@example.com",
};

/** Signs in as the person on the Finnish sign-in page, which `page` is showing. */
export async function choosePersona(page, persona) {
  const main = page.getByRole("main");
  const email = emails[persona];
  if (!email) return main.getByRole("button", { name: persona }).click();
  await main.getByLabel("Sähköpostiosoite").fill(email);
  await main.getByRole("button", { name: "Jatka", exact: true }).click();
}
