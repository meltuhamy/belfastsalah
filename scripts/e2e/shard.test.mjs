import { readdirSync, readFileSync } from "node:fs";
import { split, timingsFromReport } from "./shard.mjs";

describe("split", () => {
  it("runs every file exactly once", () => {
    const files = readdirSync("e2e").filter((f) => f.endsWith(".spec.ts"));
    const timings = JSON.parse(readFileSync("e2e/timings.json", "utf8"));
    for (const count of [1, 2, 3, 4]) {
      const all = split(files, timings, count).flatMap((s) => s.files);
      expect(all.sort()).toEqual([...files].sort());
    }
  });

  it("balances by time, longest first", () => {
    const shards = split(["a", "b", "c", "d"], { a: 10, b: 6, c: 5, d: 1 }, 2);
    expect(shards.map((s) => s.files)).toEqual([["a", "d"], ["b", "c"]]);
    expect(shards.map((s) => s.seconds)).toEqual([11, 11]);
  });

  it("counts a file it has no time for as the median", () => {
    const shards = split(["a", "b", "c", "new"], { a: 1, b: 5, c: 9 }, 2);
    expect(shards.map((s) => s.seconds)).toEqual([10, 10]);
  });
});

describe("timingsFromReport", () => {
  it("sums each file's tests, first attempts only", () => {
    const result = (duration) => ({ duration });
    const report = {
      suites: [
        {
          specs: [{ file: "a.spec.ts", tests: [{ results: [result(1500), result(9000)] }] }],
          suites: [
            { specs: [{ file: "a.spec.ts", tests: [{ results: [result(500)] }] }] },
            { specs: [{ file: "b.spec.ts", tests: [{ results: [] }, { results: [result(250)] }] }] },
          ],
        },
      ],
    };
    expect(timingsFromReport(report)).toEqual({ "a.spec.ts": 2, "b.spec.ts": 0.3 });
  });
});
