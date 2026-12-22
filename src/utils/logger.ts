// Console logger + per-scenario file transport factory
import { createLogger, format, transports } from 'winston';

const line = format.printf((i) => `${i.level}: ${String(i.timestamp)}: ${String(i.message)}`);

const logger = createLogger({
  level: 'info',
  transports: [
    new transports.Console({
      format: format.combine(format.timestamp({ format: 'MMM-DD-YYYY HH:mm:ss' }), format.colorize(), line),
    }),
  ],
});

export default logger;

/** Per-scenario log file (inside test-results/, which the runner clears at the start of every run). */
export function logFilePath(scenarioName: string): string {
  return `test-results/logs/${scenarioName}/log.log`;
}

export function options(scenarioName: string) {
  return {
    transports: [
      new transports.File({
        filename: logFilePath(scenarioName),
        level: 'info',
        format: format.combine(format.timestamp({ format: 'MMM-DD-YYYY HH:mm:ss' }), line),
      }),
    ],
  };
}
