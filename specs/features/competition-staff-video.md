# Competition staff and video

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `CMP` |
| **Requirements** | [§2.3](../requirements/2-roles-and-permissions.md#23-competition-roles), [§4.7](../requirements/4.07-results-and-video.md) video streaming, [§8](../requirements/8-screens.md) |
| **UX flows** | F8 |
| **Depends on** | [competitions.md](competitions.md), [authorization.md](../authorization.md) |
| **Last updated** | 21.12.2026 |

Part of the competition area. Its IDs stay in that area (`BR-CMP-024` to `BR-CMP-027`, `AC-CMP-017`, `AC-CMP-018`). Competitions and people come from [sample-data.md](../sample-data.md).

## 1. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Staff | Normal | Rows by role: name, role, primary contact star. "Add", "Remove" for those who may assign | F8 |
| Staff | No manager | Warning: "This competition has no competition manager." | F8 |
| Video settings | Normal | Layout choice, one URL field per tatami (up to 4), block editor, preview | F8 |
| Video settings | Read-only | For those who may not edit the video: the layout and the addresses as text, with "Only the competition's staff can change this" | F8 |
| Video settings | Invalid URL | "Use a YouTube or Vimeo address." | F8 |

## 2. Business rules

### Staff

| ID | Rule | Source |
|---|---|---|
| `BR-CMP-024` | Competition roles are given to accounts by holders of `competition_staff.assign` (Administrators and Commission, any role; Coordinators Q7). On creation the creator is assigned as Competition Manager under BR-CMP-006. A Competition Manager adds Competition Managers and Competition Responsibles to their own competition and removes Competition Responsibles, but doesn't remove Competition Managers or set the primary contact (Q229). An added Competition Manager has the same rights in that competition, and no right to create competitions (BR-CMP-006). One account may hold several roles in the same competition, each role once. A role takes effect, and a removal ends it, at the account's next request. At most one Competition Manager is the primary contact; removing that manager clears it | §2.3, Q7 and Q229 (working assumptions), Q225, Q226 |
| `BR-CMP-025` | The staff list (names and roles) is shown to holders of `competition.view_manage` for the competition. It is not public, and no staff contact details are shown. The primary contact's notification email is the Reply-To of the competition's emails; public contact information belongs on the Contacts info page | §2.3, Q83 |

### Video

| ID | Rule | Source |
|---|---|---|
| `BR-CMP-026` | A competition has at most one stream per tatami, for tatami 1 to 4 and not above `tatami_count`. A stream URL must be `https` on YouTube (`youtube.com`, `www.youtube.com`, `youtu.be`) or Vimeo (`vimeo.com`, `player.vimeo.com`); any address form on these hosts that names one video is accepted, including YouTube `/watch?v=…` and `/live/…`. Judokisa stores it and derives the embed address. Lowering `tatami_count` below a tatami with a stream is refused (409 `tatami_has_stream`) | §4.7, §6 Video Platforms |
| `BR-CMP-027` | The video page uses the layout `grid` or `single_with_selector`. Blocks next to the streams use the info page block types (features/info-pages.md); no custom HTML | §4.7 |

## 3. Acceptance criteria

### `AC-CMP-017` — Staff assignment

Verifies: `BR-CMP-024`, `BR-CMP-025`

```gherkin
Given an Administrator adds Leena Virtanen as Competition Manager of Espoon Kevätjudo 2027
And marks her as primary contact
Then she can edit its settings and its video at her next request
When Leena adds Mikko Rantanen as Competition Responsible and Heidi Laine as Competition Manager
Then both roles are saved
And Heidi can edit the settings of Espoon Kevätjudo 2027, but can't create a competition
When Heidi tries to remove Leena, or to make herself the primary contact
Then the request is denied with 403
When Heidi removes Mikko
Then he has no role in the competition at his next request
When the Administrator removes Leena's manager role
Then the competition has no primary contact
And Leena can't edit it at her next request
When a visitor reads the competition
Then no staff member is named
```

### `AC-CMP-018` — Stream addresses

Verifies: `BR-CMP-026`, `BR-CMP-027`

```gherkin
Given Lahden Marraskuun Judo 2026 has 3 tatami
When its Competition Responsible sets a YouTube URL for tatami 1 and layout single_with_selector
Then the video page shows one large stream with a tatami selector
When they set a stream for tatami 4
Then the request is denied with 422
When they set "http://example.com/live" for tatami 2
Then the request is denied with 422
When they set a Vimeo URL for tatami 3
And its manager lowers the tatami count to 2
Then the request is denied with 409 "tatami_has_stream"
```
