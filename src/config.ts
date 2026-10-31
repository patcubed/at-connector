import { z } from "zod";

const EnvSchema = z.object({
  AT_API_KEY: z.string().min(1, "AT_API_KEY is required"),
  GTFS_DB_PATH: z.string().min(1).default("data/gtfs.sqlite"),
  PORT: z.coerce.number().int().positive().default(3000),
  MCP_PATH: z.string().startsWith("/").default("/mcp"),
});

export type Config = {
  readonly atApiKey: string;
  readonly gtfsDbPath: string;
  readonly port: number;
  readonly mcpPath: string;
};

export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid config: ${issues}`);
  }
  const parsed = result.data;
  return {
    atApiKey: parsed.AT_API_KEY,
    gtfsDbPath: parsed.GTFS_DB_PATH,
    port: parsed.PORT,
    mcpPath: parsed.MCP_PATH,
  };
}
