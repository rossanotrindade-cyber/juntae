/**
 * Testa as migrations e as policies RLS num Postgres real embutido (PGlite), com um shim dos papéis
 * do Supabase (anon, authenticated, service_role e auth.uid()).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const ALICE = "11111111-1111-1111-1111-111111111111";
const BOB = "22222222-2222-2222-2222-222222222222";
const OPERATOR = "33333333-3333-3333-3333-333333333333";

let db: PGlite;

async function as<T>(role: "anon" | "authenticated" | "service_role", sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${role};`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role;");
  }
}
const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync(path.resolve("supabase/tests/supabase-shim.sql"), "utf8"));
  const dir = path.resolve("supabase/migrations");
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(path.join(dir, f), "utf8"));

  // Seed como superusuário (equivalente ao service_role/coletor).
  await db.exec(`
    insert into modalities (id, name, rules, rules_version) values ('mega-sena', 'Mega-Sena', '{}', 'fase-b-1') on conflict do nothing;
    insert into contests (modality_id, number, draw_date, status, source, fetched_at)
      values ('mega-sena', 1001, '2026-12-03', 'published', 'fixture-demo', now());
    insert into draw_segments values (1, 'dezenas', 'numbers', '[1,2,3,4,5,6]');
    insert into prize_tiers values (1, '6', '6 acertos', 0, 0);
    insert into profiles (id, auth_id, name, phone_e164, phone_verified_at, adult_declared_at, terms_version, privacy_version)
      values ('aaaaaaaa-0000-0000-0000-000000000001', '${ALICE}', 'Alice', '+5511987654321', now(), now(), 't', 'p'),
             ('bbbbbbbb-0000-0000-0000-000000000002', '${BOB}', 'Bob', '+5521999990000', now(), now(), 't', 'p');
    insert into games (id, profile_id, modality_id, first_contest, rules_version)
      values ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'mega-sena', 1001, 'fase-b-1'),
             ('bbbbbbbb-1111-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'mega-sena', 1001, 'fase-b-1');
    insert into game_entries (id, game_id, entry) values
      ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', '{"kind":"pick","numbers":[1,2,3,4,5,6]}'),
      ('bbbbbbbb-2222-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', '{"kind":"pick","numbers":[7,8,9,10,11,12]}');
    insert into awards (game_entry_id, contest_id, tier_id, combinations, amount) values ('aaaaaaaa-2222-0000-0000-000000000001', 1, '6', 1, null);
    insert into staff_members values ('${OPERATOR}', 'results_operator', true, now());
    insert into result_revisions (contest_id, actor, reason, before_hash, after_hash) values (1, 'operator:${OPERATOR}', 'teste', 'a', 'b');
  `);
}, 60_000);

afterAll(async () => db?.close());

describe("RLS deny-by-default", () => {
  it("todas as tabelas públicas têm RLS habilitado e forçado", async () => {
    const r = await rows(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and (not c.relrowsecurity or not c.relforcerowsecurity)`);
    expect(r).toEqual([]);
  });

  it("resultados publicados são leitura pública (anon)", async () => {
    const r = await as("anon", null, () => rows("select number from contests"));
    expect(r).toEqual([{ number: 1001 }]);
    expect(await as("anon", null, () => rows("select key from draw_segments"))).toHaveLength(1);
  });

  it("anon e usuários não alteram resultados; só o coletor (service_role)", async () => {
    await expect(as("anon", null, () => db.query("insert into contests (modality_id, number, draw_date, status, source, fetched_at) values ('mega-sena', 9, '2026-12-01', 'published', 'x', now())"))).rejects.toThrow();
    await expect(as("authenticated", ALICE, () => db.query("update prize_tiers set winners = 99"))).resolves.toMatchObject({ affectedRows: 0 });
    const r = await as("service_role", null, () => db.query("update prize_tiers set winners = 1 where tier_id = '6'"));
    expect(r.affectedRows).toBe(1);
  });

  it("anon não lê perfis, jogos nem prêmios", async () => {
    for (const t of ["profiles", "games", "game_entries", "awards", "audit_log", "result_revisions", "staff_members"]) {
      expect(await as("anon", null, () => rows(`select * from ${t}`)), t).toEqual([]);
    }
  });

  it("usuário só vê o próprio perfil, jogos e prêmios (sem acesso cruzado)", async () => {
    expect(await as("authenticated", ALICE, () => rows("select name from profiles"))).toEqual([{ name: "Alice" }]);
    expect(await as("authenticated", BOB, () => rows("select name from profiles"))).toEqual([{ name: "Bob" }]);
    expect(await as("authenticated", BOB, () => rows("select * from awards"))).toEqual([]);
    expect(await as("authenticated", ALICE, () => rows("select tier_id from awards"))).toEqual([{ tier_id: "6" }]);
    expect(await as("authenticated", ALICE, () => rows("select id from game_entries"))).toEqual([{ id: "aaaaaaaa-2222-0000-0000-000000000001" }]);
  });

  it("usuário não grava jogo em nome de outro nem altera jogo alheio", async () => {
    await expect(as("authenticated", ALICE, () => db.query(
      "insert into games (profile_id, modality_id, first_contest, rules_version) values ('bbbbbbbb-0000-0000-0000-000000000002', 'mega-sena', 1002, 'x')",
    ))).rejects.toThrow(/row-level security/);
    const upd = await as("authenticated", ALICE, () => db.query("update game_entries set entry = '{}' where id = 'bbbbbbbb-2222-0000-0000-000000000002'"));
    expect(upd.affectedRows).toBe(0);
    const del = await as("authenticated", ALICE, () => db.query("delete from games where id = 'bbbbbbbb-1111-0000-0000-000000000002'"));
    expect(del.affectedRows).toBe(0);
  });

  it("usuário não cria prêmio para si (escrita só pelo servidor)", async () => {
    await expect(as("authenticated", ALICE, () => db.query(
      "insert into awards (game_entry_id, contest_id, tier_id, combinations) values ('aaaaaaaa-2222-0000-0000-000000000001', 1, '5', 1)",
    ))).rejects.toThrow(/row-level security/);
  });

  it("usuário não troca telefone verificado pelo cliente", async () => {
    await expect(as("authenticated", ALICE, () => db.query("update profiles set phone_e164 = '+5511900000000'"))).rejects.toThrow(/campo protegido/);
    const ok = await as("authenticated", ALICE, () => db.query("update profiles set name = 'Alice S.'"));
    expect(ok.affectedRows).toBe(1);
  });

  it("usuário não se promove a equipe; operador lê revisões, usuário comum não", async () => {
    await expect(as("authenticated", ALICE, () => db.query(`insert into staff_members values ('${ALICE}', 'admin', true, now())`))).rejects.toThrow();
    expect(await as("authenticated", ALICE, () => rows("select * from result_revisions"))).toEqual([]);
    expect(await as("authenticated", OPERATOR, () => rows("select reason from result_revisions"))).toEqual([{ reason: "teste" }]);
    expect(await as("authenticated", OPERATOR, () => rows("select * from audit_log"))).toEqual([]); // só admin
  });

  it("revisão de resultado gera trilha de auditoria automaticamente", async () => {
    const r = await rows("select action, entity_id from audit_log where action = 'result.revised'");
    expect(r).toEqual([{ action: "result.revised", entity_id: "1" }]);
  });

  it("chave única impede prêmio duplicado para jogo+concurso+faixa", async () => {
    await expect(db.query("insert into awards (game_entry_id, contest_id, tier_id, combinations) values ('aaaaaaaa-2222-0000-0000-000000000001', 1, '6', 1)")).rejects.toThrow(/duplicate key/);
  });

  it("concurso é único por modalidade e Teimosinha é limitada", async () => {
    await expect(db.query("insert into contests (modality_id, number, draw_date, status, source, fetched_at) values ('mega-sena', 1001, '2026-12-03', 'published', 'x', now())")).rejects.toThrow(/duplicate key/);
    await expect(db.query("insert into games (profile_id, modality_id, first_contest, contests_count, rules_version) values ('aaaaaaaa-0000-0000-0000-000000000001', 'mega-sena', 1, 13, 'x')")).rejects.toThrow(/check/);
  });

  it("telefone precisa estar em E.164 brasileiro de celular", async () => {
    await expect(db.query("insert into profiles (auth_id, name, phone_e164, phone_verified_at, adult_declared_at, terms_version, privacy_version) values (gen_random_uuid(), 'X Y', '11987654321', now(), now(), 't', 'p')")).rejects.toThrow(/check/);
  });
});
