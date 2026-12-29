# How the current site is used

| | |
|---|---|
| **Status** | Draft (a quiet period only; a busy weekend comes next, #909) |
| **Related** | [architecture.md §4](../architecture.md#4-service-mapping), [api/conventions.md §10](../api/conventions.md#10-caching), [operations.md §10](../operations.md), [ADR-0003](../adr/0003-database.md), #907, #909 |
| **Sources** | Web server logs of the current Judokisa, 15.12.2026 02:00 to 29.12.2026 12:14 |
| **Last updated** | 29.12.2026 |

What the logs of the current service say about who uses it, when, and what the new one must handle. This is background for decisions, not a specification.

**Main findings**

1. **Real use is small and mostly on phones:** about 720 likely visitors and 1,200 page requests a day, 71 % of the page requests from phones.
2. **Programs make nearly all the traffic.** Likely people make 7 % of all requests and 3 % of the page requests.
3. **Crawlers mostly read old result pages.** Those are ready-made files today. On the new site they come from the database, unless they are cached.
4. **The site is never quiet for long,** because crawlers and a monitor visit it all the time. People alone would leave it quiet for more than 10 minutes about 22 times a day.
5. **Load is very low, with short bursts from single programs,** up to 443 page requests in one second.

## 1. The data and its limits

- Two weeks before and during Christmas. 13 of the 15 days are complete. The period was picked as a quiet one, so **it says nothing about registration openings or competition days**. The "next matches" page was still opened every day.
- 24 to 26 December are holidays. Only one complete week (21 to 27 December) is included.
- **"Page request"** means a page or a call to the application, not a style sheet, script, image, font or document. It includes result pages, which are files on the current site, and scans for weaknesses.
- **"Likely people"** is an estimate. It leaves out programs that say what they are, scans, and visitors that look like a browser but behave like a program: a computer that never loads a style sheet or an image, activity in 18 or more hours of a day, or 30 pages within a minute. Counting only visitors that loaded such a file would give 27 % fewer page requests.
- A visitor is an address and a browser on one day. Shared and changing addresses distort the number, programs can pretend to be a browser, and an iPad often looks like a Mac.
- Times are Finnish time. Response times are not logged.
- **Privacy:** the logs contain IP addresses. They were analyzed on one computer with scripts that output only totals, and the unpacked copies were deleted. This file has no addresses, names or single visits.

## 2. Traffic a day

Mean of the 13 complete days.

| | Mean | Lowest to highest | A month (estimate) |
|---|---|---|---|
| All requests | 47,700 | 27,200 to 81,400 | 1.45 million |
| Page requests | 36,700 | 18,200 to 67,700 | 1.12 million |
| of which to the application, not to ready-made result pages | 7,800 | 5,400 to 14,600 | 236,000 |
| Page requests by likely people | 1,160 | 720 to 1,930 | 35,000 |
| Likely visitors | 720 | 420 to 1,440 | – |
| Successful writes by likely people | 24 | 4 to 67 | 700 |
| Data sent | 500 MB | 290 to 730 MB | 15 GB |

| Day | All requests | Page requests | by likely people | Likely visitors |
|---|---|---|---|---|
| Tue 15.12. (partial) | 33,159 | 24,288 | 1,220 | 543 |
| Wed 16.12. | 34,332 | 25,023 | 1,340 | 655 |
| Thu 17.12. | 53,133 | 44,187 | 1,065 | 590 |
| Fri 18.12. | 54,349 | 43,671 | 834 | 604 |
| Sat 19.12. | 49,712 | 34,126 | 1,186 | 701 |
| Sun 20.12. | 51,560 | 43,149 | 1,053 | 481 |
| Mon 21.12. | 60,865 | 49,454 | 1,126 | 621 |
| Tue 22.12. | 81,392 | 67,689 | 989 | 541 |
| Wed 23.12. | 38,830 | 31,246 | 715 | 682 |
| Thu 24.12. (holiday) | 32,423 | 26,378 | 736 | 417 |
| Fri 25.12. (holiday) | 27,191 | 18,219 | 1,079 | 511 |
| Sat 26.12. (holiday) | 40,227 | 25,509 | 1,457 | 785 |
| Sun 27.12. | 46,204 | 34,398 | 1,528 | 1,352 |
| Mon 28.12. | 50,360 | 33,841 | 1,927 | 1,440 |
| Tue 29.12. (partial) | 29,829 | 20,967 | 753 | 944 |

Likely visitors about doubled on 27 and 28 December. The reason isn't known.

## 3. When people visit

**By weekday,** complete days only. With one or two of each, this is a hint and not a pattern.

| | Mon | Tue | Wed | Thu | Fri | Sat | Sun |
|---|---|---|---|---|---|---|---|
| Days (of which holidays) | 2 | 1 | 2 | 2 (1) | 2 (1) | 2 (1) | 2 |
| Page requests by likely people | 1,526 | 989 | 1,028 | 900 | 956 | 1,322 | 1,290 |

**By week:** the only complete week, 21 to 27 December, had 327,000 requests and 252,900 page requests, 7,630 of them by likely people.

**By hour:** page requests in an hour, as mean / highest for likely people and as mean for everybody. Weekdays are without 24 and 25 December.

| Hour | People, weekday | People, weekend | Everybody, weekday | Everybody, weekend |
|---|---|---|---|---|
| 00 | 34 / 61 | 47 / 94 | 2,421 | 1,243 |
| 01 | 25 / 59 | 25 / 38 | 2,002 | 1,782 |
| 02 | 16 / 34 | 42 / 63 | 2,408 | 1,445 |
| 03 | 10 / 30 | 14 / 29 | 1,910 | 1,162 |
| 04 | 11 / 36 | 11 / 18 | 1,778 | 4,870 |
| 05 | 15 / 29 | 15 / 29 | 1,705 | 2,520 |
| 06 | 13 / 45 | 10 / 29 | 1,206 | 1,199 |
| 07 | 37 / 61 | 20 / 34 | 1,485 | 993 |
| 08 | 38 / 90 | 42 / 43 | 1,310 | 816 |
| 09 | 59 / 116 | 62 / 109 | 1,479 | 900 |
| 10 | 61 / 102 | 67 / 140 | 2,370 | 1,058 |
| 11 | 60 / 81 | 59 / 79 | 1,287 | 1,110 |
| 12 | 68 / 115 | 80 / 141 | 1,261 | 1,203 |
| 13 | 70 / 164 | 82 / 117 | 1,644 | 1,446 |
| 14 | 88 / 166 | 62 / 108 | 1,545 | 1,122 |
| 15 | 61 / 81 | 63 / 83 | 1,102 | 988 |
| 16 | 63 / 176 | 76 / 97 | 1,362 | 1,196 |
| 17 | 61 / 122 | 62 / 101 | 1,181 | 1,373 |
| 18 | 79 / 186 | 60 / 95 | 1,208 | 1,054 |
| 19 | 69 / 116 | 54 / 85 | 1,194 | 1,470 |
| 20 | 60 / 100 | 97 / 118 | 1,986 | 1,064 |
| 21 | 78 / 161 | 79 / 100 | 2,116 | 1,333 |
| 22 | 63 / 119 | 96 / 181 | 2,109 | 1,482 |
| 23 | 65 / 97 | 81 / 126 | 2,329 | 1,463 |

- People: quiet from about 1 to 7, then even from 9 to midnight. Weekend evenings are the busiest.
- Computers are used most from 9 to 15 on weekdays, phones in the evening.
- Programs don't follow the day. Their busiest hours were at night.

## 4. Who visits

**Likely people by device**

| Device | Page requests | Visits a day | Pages a visit, mean |
|---|---|---|---|
| Phone | 71 % | about 390 | 2.1 |
| Computer | 27.5 % | about 70 | 4.7 |
| Tablet | 1.4 % | about 6 | 2.7 |

- At least half of the phone and computer visits are to one page.
- **Systems,** by page requests: Android 38 %, iPhone and iPad 34 %, Windows 20 %, Mac (and some iPads) 5 %, Linux 2 %.
- **Browsers:** Chrome 58 %, Safari 21 %, Firefox 6 %, Edge 6 %, Samsung 4 %, and about 5 % inside another app, mostly Google's and Snapchat.
- **Very old browsers** are under 2 % of the page requests, and some of them are probably programs.
- **Phones** open mostly competition pages and the front page, then results. **Computers** open mostly competition pages, the "next matches" page and the front page.

**All traffic by kind**

| Kind | Requests | Share | Page requests | In bursts? |
|---|---|---|---|---|
| AI crawlers and AI search | 201,700 | 29.5 % | 155,700 | Yes |
| SEO tools and other crawlers | 154,200 | 22.6 % | 150,400 | Somewhat |
| Programs that look like a browser (estimate) | 147,500 | 21.6 % | 116,000 | Somewhat |
| Search engines | 62,900 | 9.2 % | 39,100 | Somewhat |
| **Likely people** | **50,600** | **7.4 %** | **17,000** | Somewhat |
| Scans for weaknesses | 35,400 | 5.2 % | 28,800 | Yes |
| Link previews | 7,600 | 1.1 % | 7,200 | No |
| Monitor, about every 5 minutes | 4,100 | 0.6 % | 4,100 | No |
| AI assistants that fetch a page for a person | 1,500 | 0.2 % | 1,200 | Yes |
| Judo apps and integrations | 1,400 | 0.2 % | 1,300 | Yes |
| Other | 16,700 | 2.4 % | 1,300 | – |

The four largest named programs are SemrushBot (109,900 requests), GPTBot (77,000), Googlebot (46,700) and ClaudeBot (31,300).

## 5. Peaks

| Page requests | Everybody | Likely people |
|---|---|---|
| Busiest day | 67,689 | 1,927 |
| Busiest hour | 15,499 | 186 |
| Busiest minute | 4,960 | 30 |
| Busiest second | 443 | 10 |
| 99 % of minutes are below | 146 | 8 |

The busiest day and hour were crawlers on result pages, the busiest minute a program that looked like a browser, and the busiest second a scan. The current site answered with a server error twice in two weeks.

## 6. Quiet periods

Time between two requests to the application. It matters for a database that goes to sleep when it isn't used (ADR-0003).

| Requests counted | Longest pause | Pauses over 10 minutes a day | Pauses over 30 minutes a day |
|---|---|---|---|
| Everybody | 5.1 min | 0 | 0 |
| Without crawlers, scans, hidden programs and the monitor | 26 min | 2.9 | 0 |
| Likely people only | 82 min | 25 | 3.5 |

If only people kept the database awake, about 3 % of their requests to the application would come after a pause of more than 10 minutes.

Counting result pages too, people's pauses of more than 10 minutes are 22 a day, and 2 % of their page requests come after one.

## 7. What this means for the new site

- **Caching decides the load, more than the choice of database.** Our public answers are cached for 5 or 60 seconds. That helps when many people open one page. It hardly helps when a crawler opens thousands of different pages once each. Results of old competitions rarely change, so they are the first candidates for a long cache time. What must disappear from them, such as a page that a competitor hides, needs a way out of the cache. To decide in #909.
- **Database cost:** if every page request reached Aurora DSQL, this traffic would cost about $0 to 15 a month. That is 0.05 to 1.5 processing units (DPU) a page, which is a guess that #907 will measure, at $9.50 per million in Stockholm (price list, December 2026), after 100,000 free units a month.
- **Cold starts:** a check every 5 minutes, like today's monitor, may keep the database awake. #907 will show it. The better the cache works, the less other traffic does that. Staging will be much quieter than production.
- **Limits are needed with any database,** because single programs send hundreds of requests a second. The limits per address in operations.md §10 use AWS WAF, which staging can't have in front of CloudFront for now.
- **Phones first,** as the UX brief says, is right. At least half of the visits are to one page, so that page must be fast and complete by itself.

## 8. Next

The same analysis for a busy competition weekend, and if possible for an opening of registration (#909). Compare the busiest minute of likely people, the pages they open, how many follow the competition live, and the share of phones.
