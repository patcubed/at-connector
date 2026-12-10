import { z } from "zod";

const ALLOWED_OTP_URLS = new Set(["http://127.0.0.1:8080", "http://otp:8080"]);

const EnvSchema = z.object({
  AT_API_KEY: z.string().min(1, "AT_API_KEY is required"),
  GTFS_DB_PATH: z.string().min(1).default("data/gtfs.sqlite"),
  PORT: z.coerce.number().int().positive().default(3000),
  MCP_PATH: z.string().startsWith("/").default("/mcp"),
  OTP_URL: z
    .string()
    .default("http://127.0.0.1:8080")
    .refine((url) => ALLOWED_OTP_URLS.has(url), {
      message: "OTP_URL must be http://127.0.0.1:8080 or http://otp:8080",
    }),
  // Public origin (e.g. https://transit.example.com), used for absolute icon URLs in serverInfo.
  PUBLIC_URL: z
    .string()
    .regex(/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i, {
      message: "PUBLIC_URL must be a bare https origin like https://transit.example.com",
    })
    .transform((url) => url.replace(/\/$/, ""))
    .optional(),
  // Domain-verification token from OpenAI's plugin dashboard, served at /.well-known/openai-apps-challenge.
  OPENAI_APPS_CHALLENGE: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._~-]{1,512}$/, { message: "OPENAI_APPS_CHALLENGE must be a plain token" })
    .optional(),
});

export type Config = {
  readonly atApiKey: string;
  readonly gtfsDbPath: string;
  readonly port: number;
  readonly mcpPath: string;
  readonly otpUrl: string;
  readonly publicUrl: string | undefined;
  readonly openaiAppsChallenge: string | undefined;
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
    otpUrl: parsed.OTP_URL,
    publicUrl: parsed.PUBLIC_URL,
    openaiAppsChallenge: parsed.OPENAI_APPS_CHALLENGE,
  };
}
