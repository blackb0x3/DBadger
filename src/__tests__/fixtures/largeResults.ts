import type { JsonValue } from "../../types";

export const LARGE_RESULT_PROFILE_ROW_COUNTS = [1_000, 10_000] as const;

export function makeLargeTableRows(count: number): Record<string, JsonValue>[] {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Row ${index + 1}`,
    status: index % 2 === 0 ? "open" : "closed",
    amount: index * 1.25,
    payload: {
      bucket: index % 10,
      marker: `payload-${index + 1}`,
    },
  }));
}
