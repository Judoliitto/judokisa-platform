// Stream addresses and the embed addresses derived from them (features/competition-staff-video.md BR-CMP-026;
// privacy-and-data.md BR-PRV-013: YouTube's privacy-enhanced domain, Vimeo's do-not-track).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { videoEmbed } from "../src/competitions/video.ts";

const NOCOOKIE = "https://www.youtube-nocookie.com/embed/P2Rsiwl2RYE";

describe("videoEmbed (BR-CMP-026)", () => {
  it("derives the youtube-nocookie.com player from every YouTube form that names one video", () => {
    for (const address of [
      "https://www.youtube.com/live/P2Rsiwl2RYE",
      "https://youtube.com/live/P2Rsiwl2RYE?si=abc",
      "https://www.youtube.com/watch?v=P2Rsiwl2RYE",
      "https://www.youtube.com/watch?v=P2Rsiwl2RYE&t=42s",
      "https://youtu.be/P2Rsiwl2RYE",
      "https://www.youtube.com/embed/P2Rsiwl2RYE",
      "https://www.youtube.com/shorts/P2Rsiwl2RYE",
    ]) {
      assert.deepEqual(videoEmbed(address), { provider: "youtube", embedUrl: NOCOOKIE }, address);
    }
  });

  it("derives the Vimeo player with dnt=1, keeping an unlisted video's hash", () => {
    assert.deepEqual(videoEmbed("https://vimeo.com/123456789"), {
      provider: "vimeo",
      embedUrl: "https://player.vimeo.com/video/123456789?dnt=1",
    });
    assert.deepEqual(videoEmbed("https://vimeo.com/123456789/abcdef1234"), {
      provider: "vimeo",
      embedUrl: "https://player.vimeo.com/video/123456789?dnt=1&h=abcdef1234",
    });
    assert.deepEqual(videoEmbed("https://player.vimeo.com/video/123456789?h=abcdef1234"), {
      provider: "vimeo",
      embedUrl: "https://player.vimeo.com/video/123456789?dnt=1&h=abcdef1234",
    });
  });

  it("refuses addresses that are not https on YouTube or Vimeo, or don't name one video", () => {
    for (const address of [
      "http://www.youtube.com/live/P2Rsiwl2RYE",
      "https://m.youtube.com/watch?v=P2Rsiwl2RYE",
      "https://www.youtube.com.example.com/live/P2Rsiwl2RYE",
      "https://user@www.youtube.com/live/P2Rsiwl2RYE",
      "https://www.youtube.com:8443/live/P2Rsiwl2RYE",
      "https://www.youtube.com/channel/UCabcdefghijk",
      "https://www.youtube.com/playlist?list=PL123",
      "https://www.youtube.com/watch",
      "https://www.youtube.com/live/short",
      "https://www.youtube.com/live/P2Rsiwl2RYE/extra",
      "https://youtu.be/",
      "https://vimeo.com/channels/staffpicks",
      "https://vimeo.com/123/not-a-hash!",
      "https://player.vimeo.com/123456789",
      "javascript:alert(1)",
      "not a url",
      "",
    ]) {
      assert.equal(videoEmbed(address), null, address);
    }
  });
});
