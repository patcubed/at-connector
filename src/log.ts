import { pino } from "pino";

// No pid/hostname, and never request data: logs hold tool name, duration and outcome only.
export const logger = pino({ base: undefined, level: process.env["LOG_LEVEL"] ?? "info" });

export function logToolCall(tool: string, ms: number, ok: boolean): void {
  logger.info({ tool, ms, ok });
}
