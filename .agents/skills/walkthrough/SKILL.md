---
name: walkthrough
description: Teach Markus how a part of Judokisa works, as a guided tutorial in about six steps, each with something to try and a question to answer. Writes the tutorial from the code on main, and guides through it or continues one. Use when asked for a walkthrough, tutorial or guided tour of a topic, an issue or something that was just built (e.g. "/walkthrough sign-in", "/walkthrough A10" in Claude Code, "$walkthrough sign-in" in Codex). For a map in the documentation use diagrams.
---

# Make a guided walkthrough

The argument is a topic, an issue or a slice. The result is a file that any session can guide Markus through, one step at a time: `artifacts/<topic>-walkthrough.md`.

`artifacts/` is not in Git. Always use the one in the main checkout, the first line of `git worktree list`, because a worktree's own folder disappears with it.

**Start by looking there:**

| What you find | Do |
|---|---|
| No file on the topic | [Write it](#1-find-the-facts) |
| A file with steps left | [Guide](#4-guide) from its Progress line |
| A finished file | Ask whether to repeat it or write a new one about what has changed since |
| No argument given | List the unfinished ones, and suggest one or two topics from what was merged lately |

If the topic is too wide for six steps, propose how to split it and ask which part comes first.

## 1. Find the facts

Run `git fetch` and read `origin/main`, not the local checkout. Read the code, the specs and ADRs behind it, and the issues and pull requests that built it: they say why it is so. Read earlier walkthroughs too. Continue from what they taught instead of repeating it.

Look for what is worth teaching:
- the path of one real request, change or piece of data through the parts;
- decisions where the obvious choice was wrong, and why;
- what protects against a mistake, and what would break without it;
- limits, known gaps and how to find a fault.

Leave out what the code says by itself, such as lists of files and settings.

## 2. Write the file

Use the [template](template.md). About six steps and 25 minutes.

**A step** teaches one idea and has three parts:
1. **The explanation,** short enough to read in two minutes. Explain a term the first time it appears. Link the code on GitHub's `main`. Use a table to compare things.
2. **Try:** something Markus does and sees the result of, such as a command, a page with the developer tools open, a log or a line to find in the code.
3. **A question** that makes them use the idea in a new situation: "what would break if", "what does this person see", "where do you look first". Not one that the text has already answered.

**Order:** the whole picture first, then the path of one request, then the parts that need explaining. Who may do what and how to find a fault come last.

**A Try command:**
- only reads, and needs no secrets. Say when a step needs AWS access, Docker or the local stack;
- works when it is copied by itself: full addresses, and no variable from an earlier block;
- prints only the lines that matter.

**The answers** are at the end of the file, with what is good to add and the mistakes to expect.

Plain English. Write "measured on <date>" next to a number, and say so when something is a guess. No secrets, and no real people's data.

## 3. Check it

- **Run every command** and compare the result with the text. If you can't run one, say so in the step.
- **Open every link,** and check that the code says what the step claims.
- **Look for spoilers:** the explanation, the linked code or the output of the Try must not give the answer away. A comment beside the code often does. Then change the question, or tell the guide to show the code after the answer.
- **Check each answer** against the code or by trying it, not from memory.

Then tell Markus in a few lines where the file is, what the steps are and what you couldn't check. Ask whether to start now. A new session with `/walkthrough <topic>` works as well.

## 4. Guide

**Before each step,** run its commands and read its code on `origin/main` again. If something differs from the file, say so and teach what is true now.

**In each message:**
1. Say whether the last answer was right. If it was partly right, say what is missing. If it was wrong, explain with an example and let Markus try again. Add at most one thing that is worth knowing.
2. Explain the next step in your own words, in about 10 lines, and show the few lines of code that matter.
3. Give the Try. Don't tell its result.
4. Ask the question as the last thing, and wait. Never give the answer or a hint of it with the question.

One step at a time. An answer to the question is enough to go on. A short right answer needs only a short reply. If Markus wants to go faster, drop the Try and keep the question. If they ask about something else, answer it, and then return to the open question.

**Read only.** Change nothing except the file's Progress line, which you update after each answer. Markus does what needs AWS access.

**At the end,** name in two or three lines what was learnt and what comes next. If the walkthrough showed a fault or a gap in a spec, propose an issue for it.
