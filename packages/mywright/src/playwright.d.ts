declare module 'playwright/lib/common/configLoader' {
  export function loadConfigFromFile(configFile?: string, overrides?: Record<string, unknown>): Promise<unknown>;
}

declare module 'playwright/lib/runner/testRunner' {
  export function runAllTestsWithConfig(config: unknown): Promise<'passed' | 'failed' | 'timedout' | 'interrupted'>;
}

declare module 'playwright/lib/program' {
  export const program: {
    parseAsync(args: string[]): Promise<void>
  };
}
