export interface RetryOptions {
  attempts: number;
  baseDelayMs: number;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// SIGAA intermittently answers detail postbacks with network errors or 404s,
// so every failure is retried with exponential backoff.
export async function withRetry<T>(
  task: () => Promise<T>,
  { attempts, baseDelayMs }: RetryOptions
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await wait(baseDelayMs * 2 ** attempt);
    }
  }
  throw lastError;
}
