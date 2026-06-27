import { describe, expect, it } from "vitest";

import {
  LARGE_RESULT_PROFILE_ROW_COUNTS,
  makeLargeTableRows,
} from "./fixtures/largeResults";

describe("large result profiling fixtures", () => {
  it("generates deterministic 1,000 and 10,000 row table payloads", () => {
    for (const count of LARGE_RESULT_PROFILE_ROW_COUNTS) {
      const rows = makeLargeTableRows(count);

      expect(rows).toHaveLength(count);
      expect(rows[0]).toMatchObject({ id: 1, name: "Row 1" });
      expect(rows[count - 1]).toMatchObject({
        id: count,
        name: `Row ${count}`,
      });
    }
  });
});
