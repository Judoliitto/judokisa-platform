# Judokisa API: pilot guide

For the developer of the pilot's Android app. The API gives the public data of the Finnish Judo
Federation's competition site: the calendar, competitors, results with matches and brackets, clubs
and videos. It only reads.

**Anything may change during the pilot.** Your app must ignore fields it doesn't know, and accept
values and error codes it doesn't know.

## Address and key

The examples use two variables:

```bash
export API="https://API-ADDRESS/api/v1"
export KEY="YOUR-APP-KEY"
```

`API-ADDRESS` is a placeholder. You get the real address with your key.

Send the key in the `Judokisa-App-Key` header of every request. Only reading the API description,
below, needs none. Never put it in an address. Don't send
an `Authorization` header: signing in isn't offered to outside apps, and a request with both gets 400
`multiple_credentials`.

A key has an end date and works until the end of that day in Finnish time. Ask the person who gave it
to you when that is.

## The API description

The full description (OpenAPI 3.1) lists every operation you can use, with its parameters, answers,
error codes and examples. It comes from the version of the API that answers, so it is up to date
when this guide is not. You can read it without a key, so you can start before you have one:

```bash
curl "$API/openapi.json"
```

Without a key, its answer may also be stored in shared caches (`public`). A key that doesn't work
gets 401 here too.

## What to use

| The app shows | Operations |
|---|---|
| Calendar and upcoming competitions | `listCompetitions`, `getCompetition`, `listCompetitionCategories`, `listPublicCompetitors` |
| Results | `listCompetitionResults`, `getClubMedals` |
| Matches, brackets and pools | `getClassResults` |
| Competitor history | `searchCompetitors`, then `getCompetitorPage` |
| Videos and clubs | `getCompetitionVideo`, `listClubs` |

The answers below are real ones from test data, shortened: `…` marks what is left out. Take IDs from
the answers of your own environment.

### Calendar

`when=upcoming` (the default) lists competitions that end today or later. `when=past` lists the
others, newest first.

```bash
curl -H "Judokisa-App-Key: $KEY" "$API/competitions?when=past&limit=2"
```

```json
{
  "items": [
    {
      "id": "0193a5c0-0000-7000-8000-000000000207",
      "slug": "savon-judo-2026",
      "name": "Savon Judo 2026",
      "status": "completed",
      "level": "SC",
      "area": "east",
      "city": "Kuopio",
      "startsOn": "2026-10-17",
      "endsOn": "2026-10-17",
      "registrationState": "closed",
      "registrationOpensAt": null,
      "registrationClosesAt": null
    },
    …
  ],
  "nextCursor": "WyJwYXN0IiwiMjAyNi0wOS0xOSIsIl…"
}
```

### Results of a competition

Give the competition's `id` here, not its `slug`. A competition without published results gets 404.

```bash
curl -H "Judokisa-App-Key: $KEY" "$API/competitions/0193a5c0-0000-7000-8000-000000000217/results"
```

```json
{
  "publishedAt": "2026-11-22T08:00:00.043Z",
  "classes": [
    {
      "key": "p15-38",
      "name": "P15-38",
      "category": { "code": "P15", "name": { "fi": "U15 pojat", "en": "U15 boys" } },
      "weightClass": "-38",
      "status": "in_progress",
      "competitorCount": 7,
      "competitors": [
        {
          "ref": "c1",
          "name": "Paavo Sammalkorpi",
          "club": "Orimattilan JS",
          "publicPageId": "0193a5c0-0000-7000-8000-000000100664"
        },
        …
      ],
      "placements": []
    },
    …
  ]
}
```

A competitor without `publicPageId` has no public page: show the name as plain text.

### Matches, brackets and pools

Give a class's `key` from the results above.

```bash
curl -H "Judokisa-App-Key: $KEY" "$API/competitions/0193a5c0-0000-7000-8000-000000000217/results/t18-57"
```

```json
{
  "key": "t18-57",
  "name": "T18-57",
  "category": { "code": "T18", "name": { "fi": "U18 tytöt", "en": "U18 girls" } },
  "weightClass": "-57",
  "status": "finished",
  "updatedAt": "2026-11-22T08:00:00.005Z",
  "competitors": [
    {
      "ref": "c1",
      "name": "Kaisla Koskenniska",
      "club": "Espoon JK",
      "publicPageId": "0193a5c0-0000-7000-8000-000000100734"
    },
    …
  ],
  "placements": [{ "position": 1, "ref": "c1" }, { "position": 2, "ref": "c2" }, …],
  "matches": [
    {
      "number": 1,
      "status": "finished",
      "blue": "c5",
      "white": "c2",
      "isBye": false,
      "winner": "white",
      "winningScore": "waza_ari",
      "otherReason": null,
      "goldenScore": true,
      "durationSeconds": 75,
      "score": {
        "blue": { "ippon": 0, "wazaAri": 0, "yuko": 0, "shido": 2, "hansokuMake": false },
        "white": { "ippon": 0, "wazaAri": 1, "yuko": 0, "shido": 0, "hansokuMake": false }
      }
    },
    …
  ],
  "structure": {
    "kind": "knockout",
    "rounds": [
      { "name": "quarter_final", "matches": [1, 2, 3, 4] },
      { "name": "semi_final", "matches": [5, 6] },
      { "name": "final", "matches": [11] }
    ],
    "repechage": [{ "matches": [7, 8] }],
    "bronze": [9, 10]
  }
}
```

`blue`, `white` and `ref` point to `competitors` of the same class. `structure` refers to matches by
their `number`; the description shows the other kinds, such as pools. For some age groups the
federation may show placements only: `matches` is then empty and the kind is `unknown`.

Don't publish this answer anywhere that search engines can index it.

### Competitor history

First find the person. The name goes in the body, so that names don't end up in addresses. Every word
of `q` must start a part of the first or last name, the words need at least 3 characters together,
and at most 20 people come back (`hasMore` says whether there were more). Search when the user asks
for it, not on every key press: searches have their own, lower limit.

```bash
curl -H "Judokisa-App-Key: $KEY" -H "Content-Type: application/json" -d '{"q":"koskinen"}' "$API/competitors/search"
```

```json
{
  "items": [
    {
      "personId": "0193a5c0-0000-7000-8000-000000004004",
      "firstName": "Aino",
      "lastName": "Koskinen",
      "avatar": null,
      "avatarBelt": null,
      "clubs": [{ "id": "0193a5c0-0000-7000-8000-000000001109", "name": "Seinäjoen JS" }]
    }
  ],
  "hasMore": false
}
```

Then get the page:

```bash
curl -H "Judokisa-App-Key: $KEY" "$API/competitors/0193a5c0-0000-7000-8000-000000004004"
```

```json
{
  "firstName": "Aino",
  "lastName": "Koskinen",
  "avatar": null,
  "avatarBelt": null,
  "clubs": [{ "id": "0193a5c0-0000-7000-8000-000000001109", "name": "Seinäjoen JS" }],
  "summary": {
    "competitions": 7,
    "firstPlaces": 2,
    "secondPlaces": 2,
    "thirdPlaces": 2,
    "winsByScore": { "ippon": 9, "wazaAri": 7, "yuko": 0, "other": 1, "notAvailable": 0 }
  },
  "history": [
    {
      "date": "2026-10-17",
      "competition": {
        "id": "0193a5c0-0000-7000-8000-000000000207",
        "slug": "savon-judo-2026",
        "name": "Savon Judo 2026"
      },
      "category": { "code": "T18", "name": { "fi": "U18 tytöt", "en": "U18 girls" } },
      "weightClass": "-57",
      "club": "Seinäjoen JS",
      "placement": 1
    },
    …
  ]
}
```

A page can be hidden at any time. It then answers 404 and isn't found by search, so don't keep
competitor data longer than the cache header allows.

## Data

- Dates are `YYYY-MM-DD`. Times are in UTC: show them in Finnish time (`Europe/Helsinki`).
- Texts in two languages have `fi` and `en`. `en` can be null.
- The data has people's names, clubs, grades, years of birth and results, also of children.

## Paging

`listCompetitions` and `listClubs` are paged. `limit` is 1–200, 50 by default. For the next page, send
`nextCursor` as `cursor` with the same filters. `nextCursor` is null on the last page. Don't build or
read a cursor yourself. An old or wrong one gets 400: start again from the first page.

The other operations answer with everything at once.

## Caching

Follow `Cache-Control`. You may cache in the app, in private storage.

| Answer | `Cache-Control` |
|---|---|
| Calendar, competitions, competitor lists, clubs, videos, the description | `private, max-age=60, stale-while-revalidate=300` |
| Results, club medals, matches, competitor pages | `private, max-age=5` |
| Searches and errors | `private, no-store` |

While a competition is running, ask for its results only when they are on screen, and not more often
than every 5 seconds.

## Limits

Each key may make **600 requests in any 5 minutes, of which at most 30 competitor searches**. Every
request with a valid key counts, also one that gets 403 or 404, but not one that gets 429. Over a
limit the answer is 429 with `Retry-After` in seconds.

## Errors

Errors are Problem Details (RFC 9457). Decide by `code`, not by the texts:

```json
{
  "type": "https://judokisa.fi/api/problems/unauthenticated",
  "title": "Unauthenticated",
  "status": 401,
  "code": "unauthenticated",
  "traceId": "ebf98732-cc07-40a3-984f-665319255fd8",
  "detail": "A valid credential is needed for this operation."
}
```

| Status | `code` | What the app does |
|---|---|---|
| 400 | `malformed_request`, `multiple_credentials` | Fix the request: don't send it again as it is |
| 401 | `unauthenticated` | The key is missing, wrong, ended or revoked. Stop, and ask the user for the key again. Don't retry with the same key |
| 403 | `operation_not_offered` | The operation isn't offered to outside apps. Don't call it |
| 404 | `not_found` | It doesn't exist or isn't public. The two look the same |
| 413, 415 | `payload_too_large`, `unsupported_media_type` | Fix the search request |
| 422 | `validation_failed`, `unknown_field` | Check the search text: `errors` tells what is wrong with `q` |
| 429 | `rate_limited` | Wait as long as `Retry-After` says before any new request |
| 500 | `internal_error` | Try again later. Quote `traceId` when you report it |
| 503 | `service_unavailable` | Try again after a few seconds, or as long as `Retry-After` says |

Without a valid key, an address that doesn't exist also answers 401. A competition's old slug answers
308 with the new address. If your HTTP client follows it, make sure it sends the key only to the API's
own address.

## Keeping the key safe

The key is yours alone: don't share it.

- The user pastes it into the app **once**.
- The app encrypts it with a key made in **Android Keystore** and keeps only the encrypted value, in
  the app's private storage.
- The key is **never** in the app file or its source code, in version control, in logs or crash
  reports (redact the header in HTTP logging), in addresses, or in backups (exclude it in the backup
  rules).
- A backup restored to a new phone can't decrypt the key, so the app asks for it again.

## Problems and lost keys

Contact the person who gave you the key. For a problem, tell what you asked for, when, and the
`traceId` of the answer. **Never send the key itself.**

If a key is lost or may have leaked, or a phone is lost or changed, tell them at once. They revoke
the old key and give you a new one.
