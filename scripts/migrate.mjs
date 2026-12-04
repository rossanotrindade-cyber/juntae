#!/usr/bin/env node
/**
 * Aplica as migrations de supabase/migrations no banco configurado, em ordem, uma única vez cada.
 * Roda antes do build (npm run build). Sem banco configurado, não faz nada (desenvolvimento local).
 *
 * URL: POSTGRES_URL_NON_POOLING (conexão de sessão, preferida para DDL) ou POSTGRES_URL / DATABASE_URL.
 * Cada arquivo roda numa transação; se falhar, nada daquele arquivo fica aplicado e o build para.
 * Uma trava (advisory lock) impede dois deploys simultâneos de aplicarem a mesma migration.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

const candidates = [process.env.POSTGRES_URL_NON_POOLING, process.env.POSTGRES_URL, process.env.DATABASE_URL].filter(Boolean);
if (!candidates.length) {
  console.log("[migrate] nenhum banco configurado: pulando (modo memória).");
  process.exit(0);
}

const clean = (u) => { try { const x = new URL(u); x.search = ""; return x.toString(); } catch { return u; } };
const dir = path.resolve("supabase/migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

async function connect() {
  let lastErr;
  for (const url of candidates) {
    const local = /localhost|127\.0\.0\.1/.test(url);
    const sql = postgres(clean(url), { prepare: false, max: 1, connect_timeout: 15, ssl: local ? false : "require", onnotice: () => {} });
    try {
      await sql`select 1`;
      return sql;
    } catch (e) {
      lastErr = e;
      console.warn(`[migrate] conexão falhou (${new URL(url).hostname}): ${e.message}`);
      await sql.end({ timeout: 1 }).catch(() => {});
    }
  }
  throw lastErr;
}

const sql = await connect();
try {
  await sql.unsafe(`
    create table if not exists public.juntae_migrations (name text primary key, applied_at timestamptz not null default now());
    alter table public.juntae_migrations enable row level security;
  `).simple();
  await sql`select pg_advisory_lock(hashtext('juntae:migrations'))`;
  const done = new Set((await sql`select name from public.juntae_migrations`).map((r) => r.name));
  let applied = 0;
  for (const f of files) {
    if (done.has(f)) continue;
    const body = readFileSync(path.join(dir, f), "utf8");
    const name = f.replace(/'/g, "''");
    process.stdout.write(`[migrate] aplicando ${f}… `);
    await sql.unsafe(`begin;\n${body}\n;insert into public.juntae_migrations (name) values ('${name}');\ncommit;`).simple();
    console.log("ok");
    applied++;
  }
  console.log(`[migrate] ${applied} aplicada(s), ${files.length - applied} já estavam aplicadas.`);
} catch (e) {
  console.error(`[migrate] ERRO: ${e.message}`);
  try { await sql.unsafe("rollback").simple(); } catch {}
  process.exitCode = 1;
} finally {
  await sql`select pg_advisory_unlock(hashtext('juntae:migrations'))`.catch(() => {});
  await sql.end({ timeout: 5 });
}
