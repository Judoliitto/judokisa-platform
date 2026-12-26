import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectFiles, uploadAnswer, warningGroups } from "./results-upload.ts";

const file = (name: string) => new File(["{}"], name);

describe("which files are sent", () => {
  it("takes only the needed files of a whole folder", () => {
    const selection = selectFiles(["index.html", "medals.json", "info.json"].map(file));
    assert.ok(selection.problem === null);
    assert.deepEqual(
      selection.files.map((each) => each.name),
      ["info.json"],
    );
  });

  it("says when there are none, or two of one", () => {
    assert.equal(selectFiles([file("medals.json")]).problem, "none");
    assert.equal(selectFiles([file("info.json"), file("info.json")]).problem, "duplicates");
  });
});

describe("what an answer means", () => {
  const problem = (status: number, code: string, isPublishing = true) =>
    uploadAnswer(status, undefined, { code }, isPublishing);

  it("tells each refusal with its file and row, and nothing that was sent", () => {
    const answer = uploadAnswer(
      422,
      undefined,
      {
        code: "results_files_refused",
        errors: [
          { code: "file_missing", params: { file: "matches.json", item: null } },
          { code: "something_new", params: { file: "evil", item: "x" } },
        ],
      },
      false,
    );
    assert.deepEqual(answer, {
      kind: "refused",
      refusals: [
        { code: "file_missing", file: "matches.json", item: null },
        { code: "other", file: null, item: null },
      ],
    });
  });

  it("never claims that nothing was published when it can't know", () => {
    for (const status of [500, 502, 503, 504]) {
      assert.deepEqual(uploadAnswer(status, undefined, "", true), {
        kind: "failed",
        failure: "unknown",
      });
    }
    assert.deepEqual(uploadAnswer(500, undefined, "", false), {
      kind: "failed",
      failure: "server",
    });
    assert.deepEqual(problem(503, "service_unavailable"), {
      kind: "failed",
      failure: "no_storage",
    });
  });

  it("knows the refusals of publishing", () => {
    assert.deepEqual(problem(412, "version_mismatch"), { kind: "conflict" });
    assert.deepEqual(problem(422, "warnings_not_accepted"), { kind: "warnings" });
    assert.deepEqual(problem(409, "results_not_open"), { kind: "failed", failure: "not_open" });
    assert.deepEqual(problem(403, "forbidden"), { kind: "failed", failure: "forbidden" });
    for (const code of ["validation_failed", "unknown_field"]) {
      assert.deepEqual(problem(422, code), { kind: "failed", failure: "unsendable" });
    }
  });
});

describe("warnings", () => {
  it("has one group for each code, with its classes", () => {
    assert.deepEqual(
      warningGroups([
        { code: "unfinished_class", className: "T15 -48", count: 1 },
        { code: "date_unreadable", className: null, count: 1 },
        { code: "unfinished_class", className: "P15 -38", count: 1 },
      ]),
      [
        {
          code: "unfinished_class",
          count: 2,
          classNames: ["T15 -48", "P15 -38"],
          classes: [
            { name: "T15 -48", count: 1 },
            { name: "P15 -38", count: 1 },
          ],
        },
        { code: "date_unreadable", count: 1, classNames: [], classes: [] },
      ],
    );
  });
});
