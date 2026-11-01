import { describe, expect, it } from "vitest";
import { destinationOf } from "../../src/gtfs/headsign.js";

// Real AT trip_headsign values, 1 Nov 2026.
describe("destinationOf", () => {
  it.each([
    ["Britomart To Botany Via Panmure", "Botany"],
    ["Ellerslie To Britomart", "Britomart"],
    ["Britomart To Waikowhai Via Mt Eden Rd And Hillsborough Rd", "Waikowhai"],
    ["Britomart (Lower Albert St) To Albany Station", "Albany Station"],
    ["Manukau 1 To Swanson 1 Via Waitemata 4", "Swanson"],
    ["Manukau to New Lynn 2 Via Waitemata 4", "New Lynn"],
    ["Newmarket 2 Anti Clockwise To Pukekohe 3 Via NKT 4, PPK 1", "Pukekohe"],
    ["Manukau 2 Clockwise To Newmarket 2", "Newmarket"],
  ])("%s -> %s", (headsign, expected) => {
    expect(destinationOf(headsign)).toBe(expected);
  });

  it("keeps a headsign that names only a destination", () => {
    expect(destinationOf("Botany")).toBe("Botany");
    expect(destinationOf("")).toBe("");
  });
});
