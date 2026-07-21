export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogRecord {
  event: string;
  message?: string;
  [key: string]: unknown;
}

export interface Logger {
  debug: (record: LogRecord) => void;
  info: (record: LogRecord) => void;
  warn: (record: LogRecord) => void;
  error: (record: LogRecord) => void;
}

const LEVEL_WEIGHTS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

export const nullLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined
};

export function createConsoleLogger(
  options: {
    level?: LogLevel;
    write?: (line: string) => void;
  } = {}
): Logger {
  const minimumLevel = options.level ?? parseLogLevel(process.env.LOG_LEVEL);
  const write = options.write ?? ((line) => console.log(line));

  return {
    debug: (record) => writeIfEnabled("debug", minimumLevel, record, write),
    info: (record) => writeIfEnabled("info", minimumLevel, record, write),
    warn: (record) => writeIfEnabled("warn", minimumLevel, record, write),
    error: (record) => writeIfEnabled("error", minimumLevel, record, write)
  };
}

export function parseLogLevel(value: string | undefined): LogLevel {
  if (
    value === "debug" ||
    value === "info" ||
    value === "warn" ||
    value === "error"
  ) {
    return value;
  }

  return "info";
}

export function createTimer(): {
  elapsedMs: () => number;
} {
  const startedAt = process.hrtime.bigint();

  return {
    elapsedMs: () =>
      Number((process.hrtime.bigint() - startedAt) / BigInt(1_000_000))
  };
}

function writeIfEnabled(
  level: LogLevel,
  minimumLevel: LogLevel,
  record: LogRecord,
  write: (line: string) => void
): void {
  if (LEVEL_WEIGHTS[level] < LEVEL_WEIGHTS[minimumLevel]) {
    return;
  }

  write(JSON.stringify(serializeRecord(level, record)));
}

function serializeRecord(
  level: LogLevel,
  record: LogRecord
): Record<string, unknown> {
  const serializable = toSerializable(record) as Record<string, unknown>;
  return {
    timestamp: new Date().toISOString(),
    level,
    ...serializable
  };
}

function toSerializable(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => toSerializable(item));
  }

  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};

    for (const [key, child] of Object.entries(value)) {
      if (child !== undefined) {
        output[key] = toSerializable(child);
      }
    }

    return output;
  }

  return value;
}
