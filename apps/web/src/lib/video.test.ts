import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  draftTatami,
  invalidTatami,
  providerOf,
  streamsOf,
  tatamiCountShown,
  type VideoStream,
} from "./video.ts";

describe("video", () => {
  it("names the provider of an https address on an accepted host", () => {
    assert.equal(providerOf("https://www.youtube.com/live/P2Rsiwl2RYE"), "YouTube");
    assert.equal(providerOf("https://youtu.be/abc"), "YouTube");
    assert.equal(providerOf("https://vimeo.com/123"), "Vimeo");
    assert.equal(providerOf("https://player.vimeo.com/video/123"), "Vimeo");
  });

  it("refuses http, other hosts and text that is not an address (BR-CMP-026)", () => {
    assert.equal(providerOf("http://example.com/live"), null);
    assert.equal(providerOf("https://example.com/live"), null);
    assert.equal(providerOf("http://www.youtube.com/live/x"), null);
    assert.equal(providerOf("not a url"), null);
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
    drafts[0] = { tatami: 1, url: "  https://youtu.be/a  " };
    assert.deepEqual(streamsOf(drafts), [
      { tatamiNumber: 1, url: "https://youtu.be/a" },
      { tatamiNumber: 2, url: "https://vimeo.com/9" },
    ]);
  });

  it("reports the tatami whose address is not accepted, and ignores empty ones", () => {
    const drafts = [
      { tatami: 1, url: "https://youtu.be/a" },
      { tatami: 2, url: "http://example.com/live" },
      { tatami: 3, url: "   " },
    ];
    assert.deepEqual(invalidTatami(drafts), [2]);
  });
});
