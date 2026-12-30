# How the current site is used

| | |
|---|---|
| **Status** | Draft (Christmas week only; a busy weekend comes next, #909) |
| **Related** | [architecture.md §4](../architecture.md#4-service-mapping), [api/conventions.md §10](../api/conventions.md#10-caching), [operations.md §10](../operations.md), [ADR-0003](../adr/0003-database.md), #907, #909 |
| **Sources** | Web server logs of the current Judokisa, 22.12.2026 00:00 to 29.12.2026 12:14 |
| **Last updated** | 29.12.2026 |

What the logs of the current service say about who uses it, when, and what the new one must handle. This is background for decisions, not a specification.

**Main findings**

1. **Real use is small and mostly on phones:** about 820 likely visitors and 1,200 page requests a day, 77 % of the page requests from phones.
2. **Programs make nearly all the traffic.** Likely people make 8 % of all requests and 4 % of the page requests.
3. **Crawlers mostly read old result pages.** Those are ready-made files today. On the new site they come from the database, unless they are cached.
4. **The site is never quiet for long,** because crawlers and a monitor visit it all the time. People alone would leave it quiet for more than 10 minutes about 20 times a day.
5. **Load is very low, with short bursts from single programs,** up to 320 page requests in one second.

## 1. The data and its limits

- **Seven complete days, 22 to 28 December,** and the morning of the 29th. Means are of the complete days.
- **Known bot traffic is left out** (Markus, 29.12.2026): everything before 22 December, and one burst of GPTBot, an AI crawler, on the 22nd from midnight to 5:13. That burst made 37,100 requests, 31,200 of them page requests. GPTBot's later requests are included, and so is everybody else's traffic in those hours. Such bursts can happen again, so the new site must stand them.
- **One of each weekday, and three of the seven are holidays** (24 to 26 December). It says little about a normal week, and **nothing about registration openings or competition days**.
- **"Page request"** means a page or a call to the application, not a style sheet, script, image, font or document. It includes result pages, which are files on the current site, and scans for weaknesses.
- **"Likely people"** is an estimate. It leaves out programs that say what they are, scans, and visitors that look like a browser but behave like a program: a computer that never loads a style sheet or an image, activity in 18 or more hours of a day, or 30 pages within a minute.
- A visitor is an address and a browser on one day. Shared and changing addresses distort the number, programs can pretend to be a browser, and an iPad often looks like a Mac.
- Times are Finnish time. Response times are not logged.
- **Privacy:** the logs contain IP addresses. They were analyzed on one computer with scripts that output only totals, and the unpacked copies were deleted. This file has no addresses, names or single visits.

## 2. Traffic a day

| | Mean | Lowest to highest | A month (estimate) |
|---|---|---|---|
| All requests | 39,900 | 27,200 to 50,400 | 1.2 million |
| Page requests | 29,400 | 18,200 to 36,500 | 895,000 |
| of which to the application, not to ready-made result pages | 6,700 | 5,400 to 10,700 | 205,000 |
| Page requests by likely people | 1,200 | 720 to 1,930 | 37,000 |
| Likely visitors | 820 | 420 to 1,440 | – |
| Successful writes by likely people | 26 | 4 to 67 | 800 |
| Data sent | 470 MB | 290 to 690 MB | 14 GB |

| Day | All requests | Page requests | by likely people | Likely visitors |
|---|---|---|---|---|
| Tue 22.12. (without the burst) | 44,299 | 36,484 | 972 | 539 |
| Wed 23.12. | 38,830 | 31,246 | 715 | 682 |
| Thu 24.12. (holiday) | 32,423 | 26,378 | 734 | 416 |
| Fri 25.12. (holiday) | 27,191 | 18,219 | 1,079 | 513 |
| Sat 26.12. (holiday) | 40,227 | 25,509 | 1,467 | 787 |
| Sun 27.12. | 46,204 | 34,398 | 1,521 | 1,350 |
| Mon 28.12. | 50,360 | 33,841 | 1,926 | 1,441 |
| Tue 29.12. (until 12:14) | 29,829 | 20,967 | 753 | 945 |

Likely visitors about doubled on 27 and 28 December. The reason isn't known.

## 3. When people visit

Page requests in an hour, as mean / highest for likely people and as mean for everybody. Weekdays are the 22nd, 23rd and 28th, so three days. Weekend and holidays are the 24th to 27th, so four.

| Hour | People, weekday | People, weekend and holidays | Everybody, weekday | Everybody, weekend and holidays |
|---|---|---|---|---|
| 00 | 43 / 61 | 57 / 93 | 1,799 | 1,168 |
| 01 | 35 / 38 | 36 / 48 | 1,549 | 1,980 |
| 02 | 16 / 27 | 30 / 63 | 2,355 | 1,371 |
| 03 | 15 / 30 | 17 / 29 | 1,580 | 956 |
| 04 | 10 / 21 | 14 / 19 | 1,395 | 841 |
| 05 | 17 / 21 | 12 / 29 | 1,944 | 1,004 |
| 06 | 9 / 17 | 13 / 29 | 1,315 | 978 |
| 07 | 32 / 43 | 12 / 19 | 1,308 | 980 |
| 08 | 31 / 35 | 28 / 43 | 1,404 | 822 |
| 09 | 55 / 66 | 54 / 109 | 1,415 | 1,002 |
| 10 | 71 / 102 | 66 / 140 | 1,511 | 1,196 |
| 11 | 55 / 78 | 44 / 74 | 1,299 | 954 |
| 12 | 64 / 115 | 79 / 141 | 1,065 | 910 |
| 13 | 77 / 163 | 61 / 117 | 1,192 | 936 |
| 14 | 75 / 165 | 80 / 126 | 1,174 | 843 |
| 15 | 58 / 78 | 57 / 64 | 1,116 | 986 |
| 16 | 90 / 176 | 74 / 97 | 1,519 | 1,362 |
| 17 | 52 / 114 | 60 / 101 | 1,227 | 1,266 |
| 18 | 48 / 59 | 59 / 89 | 1,280 | 1,244 |
| 19 | 73 / 109 | 78 / 121 | 1,281 | 1,148 |
| 20 | 50 / 72 | 88 / 118 | 1,010 | 1,014 |
| 21 | 69 / 138 | 69 / 100 | 1,363 | 1,160 |
| 22 | 82 / 119 | 50 / 81 | 1,368 | 903 |
| 23 | 74 / 96 | 62 / 101 | 1,389 | 1,104 |

- People: quiet from about 2 to 8, then fairly even until midnight.
- Computers are used most from 9 to 15 on weekdays, phones in the afternoon and evening.
- Programs don't follow the day. They are as busy at night as in the daytime.

## 4. Who visits

**Likely people by device**

| Device | Page requests | Visits a day | Pages a visit, mean |
|---|---|---|---|
| Phone | 77 % | about 480 | 2.0 |
| Computer | 22 % | about 65 | 4.1 |
| Tablet | 1 % | about 7 | 2.0 |

- At least half of the phone and computer visits are to one page.
- **Systems,** by page requests: Android 41 %, iPhone and iPad 37 %, Windows 17 %, Mac (and some iPads) 3 %, Linux 2 %.
- **Browsers:** Chrome 62 %, Safari 20 %, Firefox 6 %, Samsung 5 %, Edge 3 %, and about 4 % inside another app, mostly Google's.
- **Very old browsers** are about 1 % of the page requests, and some of them are probably programs.
- **Phones and computers** both open mostly competition pages, the front page and results.

**All traffic by kind**

| Kind | Requests | Share | Page requests | In bursts? |
|---|---|---|---|---|
| SEO tools and other crawlers | 83,500 | 27.0 % | 81,900 | Somewhat |
| Programs that look like a browser (estimate) | 74,300 | 24.0 % | 58,100 | Somewhat |
| AI crawlers and AI search | 65,200 | 21.1 % | 40,300 | Yes |
| Search engines | 30,400 | 9.8 % | 18,400 | Yes |
| **Likely people** | **25,600** | **8.3 %** | **9,200** | Somewhat |
| Scans for weaknesses | 14,500 | 4.7 % | 11,800 | Yes |
| Link previews | 3,800 | 1.2 % | 3,600 | No |
| Monitor, about every 5 minutes | 2,100 | 0.7 % | 2,100 | No |
| Judo apps and integrations | 700 | 0.2 % | 700 | Yes |
| AI assistants that fetch a page for a person | 300 | 0.1 % | 300 | Yes |
| Other | 8,800 | 2.9 % | 700 | – |

The largest named programs are SemrushBot (72,400 requests), Googlebot (20,500), GPTBot (8,500 besides its burst) and ClaudeBot (5,300).

## 5. Peaks

| Page requests | Everybody | Likely people |
|---|---|---|
| Busiest day | 36,484 | 1,926 |
| Busiest hour | 3,880 | 176 |
| Busiest minute | 798 | 30 |
| Busiest second | 320 | 10 |
| 99 % of minutes are at or below | 119 | 8 |

The busiest day and hour were mostly crawlers on result pages. GPTBot's burst, which is left out, was about 6,000 page requests an hour for five hours. The busiest minute and second were scans for weaknesses. The current site answered with no server errors.

## 6. Quiet periods

Time between two requests to the application. It matters for a database that goes to sleep when it isn't used (ADR-0003).

| Requests counted | Longest pause | Pauses over 10 minutes a day | Pauses over 30 minutes a day |
|---|---|---|---|
| Everybody | 5.1 min | 0 | 0 |
| Without crawlers, scans, hidden programs and the monitor | 26 min | 3.3 | 0 |
| Likely people only | 82 min | 26 | 2.3 |

If only people kept the database awake, about 3 % of their requests to the application would come after a pause of more than 10 minutes.

Counting result pages too, people's pauses of more than 10 minutes are 20 a day, and 2 % of their page requests come after one.

## 7. What this means for the new site

- **Caching decides the load, more than the choice of database.** Our public answers are cached for 5 or 60 seconds. That helps when many people open one page. It hardly helps when a crawler opens thousands of different pages once each. Results of old competitions rarely change, so they are the first candidates for a long cache time. What must disappear from them, such as a page that a competitor hides, needs a way out of the cache. To decide in #909.
- **Database cost:** if every page request reached Aurora DSQL, this traffic would cost about $0 to 12 a month. That is 0.05 to 1.5 processing units (DPU) a page, which is a guess that #907 will measure, at $9.50 per million in Stockholm (price list, December 2026), after 100,000 free units a month.
- **Cold starts:** a check every 5 minutes, like today's monitor, may keep the database awake. #907 will show it. The better the cache works, the less other traffic does that. Staging will be much quieter than production.
- **Limits are needed with any database,** because single programs send hundreds of requests a second. The limits per address in operations.md §10 use AWS WAF, which staging can't have in front of CloudFront for now.
- **Phones first,** as the UX brief says, is right. At least half of the visits are to one page, so that page must be fast and complete by itself.

## 8. Next

The same analysis for a busy competition weekend, and if possible for an opening of registration (#909). Compare the busiest minute of likely people, the pages they open, how many follow the competition live, and the share of phones.
