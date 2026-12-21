import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkAddress,
  draftTatami,
  invalidTatami,
  streamsOf,
  tatamiCountShown,
  type VideoStream,
} from "./video.ts";

describe("video", () => {
  it("accepts an https address that names one video on YouTube or Vimeo (BR-CMP-026)", () => {
    assert.deepEqual(checkAddress("https://www.youtube.com/live/P2Rsiwl2RYE"), {
      provider: "YouTube",
    });
    assert.deepEqual(checkAddress("https://youtu.be/P2Rsiwl2RYE"), { provider: "YouTube" });
    assert.deepEqual(checkAddress("https://www.youtube.com/watch?v=P2Rsiwl2RYE"), {
      provider: "YouTube",
    });
    assert.deepEqual(checkAddress("https://vimeo.com/76979871"), { provider: "Vimeo" });
    assert.deepEqual(checkAddress("https://player.vimeo.com/video/76979871"), {
      provider: "Vimeo",
    });
  });

  it("refuses a host that is not allowed, or not https, as a host problem", () => {
    assert.deepEqual(checkAddress("http://example.com/live"), { problem: "host" });
    assert.deepEqual(checkAddress("https://example.com/live"), { problem: "host" });
    assert.deepEqual(checkAddress("http://www.youtube.com/live/P2Rsiwl2RYE"), { problem: "host" });
    assert.deepEqual(checkAddress("not a url"), { problem: "host" });
  });

  it("refuses a YouTube or Vimeo address that names no one video, as a video problem", () => {
    // The server answers these with 422 (BR-CMP-026, apps/api/src/competitions/video.ts).
    assert.deepEqual(checkAddress("https://www.youtube.com/"), { problem: "video" });
    assert.deepEqual(checkAddress("https://vimeo.com/channels/staffpicks"), { problem: "video" });
    assert.deepEqual(checkAddress("https://www.youtube.com/watch?v=short"), { problem: "video" });
    assert.deepEqual(checkAddress("https://player.vimeo.com/video/"), { problem: "video" });
  });

  it("shows one field per tatami, up to four", () => {
    assert.equal(tatamiCountShown(3), 3);
    assert.equal(tatamiCountShown(6), 4);
    assert.equal(tatamiCountShown(null), 0);
  });

  it("fills the drafts from the saved streams and saves only the addresses given", () => {
    const streams: VideoStream[] = [{ tatamiNumber: 2, url: "https://vimeo.com/9" }];
    const drafts = draftTatami(streams, 3);
    assert.deepEqual(
      drafts.map((draft) => draft.url),
      ["", "https://vimeo.com/9", ""],
    );
    drafts[0] = { tatami: 1, url: "  https://youtu.be/P2Rsiwl2RYE  " };
    assert.deepEqual(streamsOf(drafts), [
      { tatamiNumber: 1, url: "https://youtu.be/P2Rsiwl2RYE" },
      { tatamiNumber: 2, url: "https://vimeo.com/9" },
    ]);
  });

  it("reports each refused tatami with its reason, and ignores empty ones", () => {
    const drafts = [
      { tatami: 1, url: "https://youtu.be/P2Rsiwl2RYE" },
      { tatami: 2, url: "http://example.com/live" },
      { tatami: 3, url: "https://vimeo.com/channels/staffpicks" },
      { tatami: 4, url: "   " },
    ];
    assert.deepEqual(invalidTatami(drafts), [
      { tatami: 2, problem: "host" },
      { tatami: 3, problem: "video" },
    ]);
  });
});
