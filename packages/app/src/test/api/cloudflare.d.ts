// Minimal ambient Cloudflare binding types, covering only what functions/ uses.
// `functions/` is type-checked through the API tests, and @cloudflare/workers-types is
// not a dependency. Declared as interfaces so they merge cleanly if the real types are added.
interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}
