/**
 * Everyday names for Auckland's train lines, mapped to the route short names AT uses since the
 * City Rail Link opened: E-W (Manukau to Swanson via Waitematā), O-W (Onehunga to Henderson via
 * Newmarket) and S-C (Pukekohe to Newmarket). Used only when a name matches no route directly.
 */
const LINE_CODES: Readonly<Record<string, readonly string[]>> = {
  western: ["E-W", "O-W"],
  west: ["E-W", "O-W"],
  eastern: ["E-W"],
  "east west": ["E-W"],
  southern: ["S-C"],
  south: ["S-C"],
  onehunga: ["O-W"],
  "onehunga west": ["O-W"],
};

/** "Western Line", "the onehunga train" -> AT line codes; [] when the name is not a known line. */
export function trainLineCodes(name: string): readonly string[] {
  const key = name
    .toLowerCase()
    .replace(/[-–]/g, " ")
    .replace(/\b(the|line|train|trains|rail)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return LINE_CODES[key] ?? [];
}
