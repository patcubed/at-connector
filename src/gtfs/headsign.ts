/**
 * AT trip headsigns read "Origin To Destination Via ...", and train ones add platform numbers
 * ("Manukau 1 To Swanson 1 Via Waitemata 4"). Returns just the destination ("Swanson").
 */
export function destinationOf(headsign: string): string {
  const parts = headsign.split(/\s+to\s+/i);
  const destination = parts[parts.length - 1] ?? headsign;
  return destination
    .replace(/\s+via\s+.*$/i, "")
    .replace(/\s+\d+$/, "")
    .trim();
}
