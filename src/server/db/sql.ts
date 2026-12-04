/**
 * Acesso ao Postgres (Supabase) no servidor. Sem URL de banco configurada, o app usa os serviços em
 * memória (desenvolvimento e testes). Com URL, todos os serviços persistentes usam o banco, o que é
 * obrigatório em hospedagem serverless (várias instâncias não compartilham memória).
 *
 * A conexão usa o usuário do servidor (ignora RLS); nunca é exposta ao navegador.
 */
import postgres from "postgres";

export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Executa fn numa transação. Dentro dela, use apenas o Sql recebido. */
  tx<T>(fn: (q: Sql) => Promise<T>): Promise<T>;
}

/** URL do banco. A integração Supabase↔Vercel define POSTGRES_URL (pooler, modo transação). */
export function databaseUrl(): string | undefined {
  return process.env.POSTGRES_URL || process.env.DATABASE_URL || undefined;
}

type PgClient = ReturnType<typeof postgres>;

function wrapPostgres(client: PgClient | postgres.TransactionSql): Sql {
  return {
    async query<T>(text: string, params: unknown[] = []) {
      return (await client.unsafe(text, params as postgres.ParameterOrJSON<never>[])) as unknown as T[];
    },
    async tx<T>(fn: (q: Sql) => Promise<T>) {
      if ("begin" in client && typeof client.begin === "function") {
        return (await (client as PgClient).begin((t) => fn(wrapPostgres(t)))) as T;
      }
      return fn(wrapPostgres(client)); // já dentro de uma transação
    },
  };
}

/** Adaptador para clientes com API { query(text, params) → { rows } } (PGlite nos testes). */
export interface RowsClient {
  query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  transaction<T>(fn: (tx: { query<R>(text: string, params?: unknown[]): Promise<{ rows: R[] }> }) => Promise<T>): Promise<T>;
}
export function wrapRowsClient(client: RowsClient, inTx = false): Sql {
  return {
    async query<T>(text: string, params: unknown[] = []) { return (await client.query<T>(text, params)).rows; },
    async tx<T>(fn: (q: Sql) => Promise<T>) {
      if (inTx) return fn(wrapRowsClient(client, true));
      return client.transaction((t) => fn(wrapRowsClient(t as RowsClient, true)));
    },
  };
}

/**
 * Remove parâmetros de query (ex.: "?sslmode=require&supa=base-pooler.x" da integração Vercel):
 * o driver os repassaria ao servidor como parâmetros de sessão desconhecidos. SSL é configurado à parte.
 */
export function cleanUrl(url: string): string {
  try { const u = new URL(url); u.search = ""; return u.toString(); } catch { return url; }
}

const g = globalThis as unknown as { __juntaeSql?: Sql | null };

/** Conexão única por instância; null quando não há banco configurado. */
export function db(): Sql | null {
  if (g.__juntaeSql !== undefined) return g.__juntaeSql;
  const url = databaseUrl();
  if (!url) return (g.__juntaeSql = null);
  const client = postgres(cleanUrl(url), {
    prepare: false, // pooler do Supabase em modo transação não suporta prepared statements
    max: Number(process.env.DB_POOL_MAX ?? 3),
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : "require",
    onnotice: () => {},
  });
  return (g.__juntaeSql = wrapPostgres(client));
}

/** Uso em testes: injeta um banco (ex.: PGlite) ou volta à memória com null. */
export function setDbForTests(sql: Sql | null) { g.__juntaeSql = sql; }
