import { createWriteStream, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ZipFile } from "yazl";
import { loadGtfs } from "../../src/gtfs/load.js";

const FIXTURE_DIR = fileURLToPath(new URL("../fixtures/gtfs-mini/", import.meta.url));

export function makeTempDir(): string {
  return mkdtempSync(join(tmpdir(), "at-connector-"));
}

export async function zipMiniGtfs(
  dir: string = makeTempDir(),
  exclude: readonly string[] = [],
): Promise<string> {
  const zipPath = join(dir, "gtfs-mini.zip");
  const zip = new ZipFile();
  readdirSync(FIXTURE_DIR)
    .filter((name) => name.endsWith(".txt") && !exclude.includes(name))
    .forEach((name) => zip.addFile(join(FIXTURE_DIR, name), name));
  zip.end();
  await new Promise<void>((resolve, reject) => {
    zip.outputStream
      .pipe(createWriteStream(zipPath))
      .on("close", () => resolve())
      .on("error", reject);
  });
  return zipPath;
}

export async function loadMiniGtfs(): Promise<string> {
  const dir = makeTempDir();
  const zipPath = await zipMiniGtfs(dir);
  const dbPath = join(dir, "gtfs.sqlite");
  await loadGtfs(zipPath, dbPath);
  return dbPath;
}
