/** Migração da Fase C no Postgres embutido (PGlite): plano protegido, limite Free e cota atômica de leituras. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const ALICE = "11111111-1111-1111-1111-111111111111";
const P_ALICE = "aaaaaaaa-0000-0000-0000-000000000001";
const P_CAIO = "cccccccc-0000-0000-0000-000000000003";
let db: PGlite;

async function as<T>(role: "authenticated" | "service_role", sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${role};`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
}
const q = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows;
const reserve = (profile: string, key: string, at = "2026-12-04T12:00:00-03:00") =>
  as("service_role", null, () => q("select * from reserve_scan($1, $2, $3)", [profile, key, at]));

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync(path.resolve("supabase/tests/supabase-shim.sql"), "utf8"));
  const dir = path.resolve("supabase/migrations");
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(path.join(dir, f), "utf8"));
  await db.exec(`
    insert into modalities (id, name, rules, rules_version) values ('mega-sena', 'Mega-Sena', '{}', 'fase-b-1') on conflict do nothing;
    insert into profiles (id, auth_id, name, phone_e164, phone_verified_at, adult_declared_at, terms_version, privacy_version)
      values ('${P_ALICE}', '${ALICE}', 'Alice', '+5511987654321', now(), now(), 't', 'p'),
             ('${P_CAIO}', '33333333-0000-0000-0000-000000000003', 'Caio', '+5531988887777', now(), now(), 't', 'p');
  `);
}, 60_000);
afterAll(async () => db?.close());

describe("plano e limite de jogos", () => {
  it("usuário não se promove a Plus pelo cliente", async () => {
    await expect(as("authenticated", ALICE, () => q(`update profiles set plan = 'plus' where auth_id = '${ALICE}'`))).rejects.toThrow(/protegido/);
  });

  it("Free: 6º jogo ativo é recusado pelo banco; excluir libera espaço", async () => {
    await as("authenticated", ALICE, async () => {
      for (let i = 0; i < 5; i++) await q(`insert into games (profile_id, modality_id, first_contest, rules_version) values ('${P_ALICE}', 'mega-sena', 100, 'v')`);
    });
    await expect(as("authenticated", ALICE, () => q(`insert into games (profile_id, modality_id, first_contest, rules_version) values ('${P_ALICE}', 'mega-sena', 100, 'v')`))).rejects.toThrow(/limite_jogos_free/);
    await as("authenticated", ALICE, () => q(`update games set deleted_at = now() where id = (select id from games where profile_id = '${P_ALICE}' limit 1)`));
    await as("authenticated", ALICE, () => q(`insert into games (profile_id, modality_id, first_contest, rules_version) values ('${P_ALICE}', 'mega-sena', 100, 'v')`));
  });

  it("Free não grava números na nuvem (backup é do Plus)", async () => {
    await expect(as("authenticated", ALICE, () => q(`insert into game_entries (game_id, entry) select id, '{}' from games where profile_id = '${P_ALICE}' and deleted_at is null limit 1`))).rejects.toThrow(/exige_plus/);
  });

  it("Plus (definido pelo servidor) passa do limite e guarda backup; downgrade não apaga", async () => {
    await as("service_role", null, () => q(`update profiles set plan = 'plus', plan_changed_at = now() where id = '${P_ALICE}'`));
    await as("authenticated", ALICE, async () => {
      await q(`insert into games (profile_id, modality_id, first_contest, rules_version) values ('${P_ALICE}', 'mega-sena', 100, 'v')`);
      await q(`insert into game_entries (game_id, entry) select id, '{"kind":"pick"}' from games where profile_id = '${P_ALICE}' and deleted_at is null limit 1`);
    });
    await as("service_role", null, () => q(`update profiles set plan = 'free' where id = '${P_ALICE}'`));
    const n = ((await q(`select count(*)::int as n from games where profile_id = '${P_ALICE}' and deleted_at is null`))[0] as { n: number }).n;
    expect(n).toBe(6);
    await expect(as("authenticated", ALICE, () => q(`insert into games (profile_id, modality_id, first_contest, rules_version) values ('${P_ALICE}', 'mega-sena', 100, 'v')`))).rejects.toThrow(/limite_jogos_free/);
  });
});

describe("cota de leituras", () => {
  it("Free: 3 leituras no mês; a 4ª é recusada; idempotência não conta duas vezes", async () => {
    expect((await reserve(P_CAIO, "chave-aaaa-1"))[0]).toMatchObject({ ok: true, used: 1, scan_limit: 3, replay: false });
    expect((await reserve(P_CAIO, "chave-aaaa-1"))[0]).toMatchObject({ ok: true, used: 1, replay: true });
    await reserve(P_CAIO, "chave-aaaa-2");
    await reserve(P_CAIO, "chave-aaaa-3");
    expect((await reserve(P_CAIO, "chave-aaaa-4"))[0]).toMatchObject({ ok: false, used: 3 });
  });

  it("falha técnica cancela e devolve a leitura", async () => {
    const [r] = await q(`select id from scan_reservations where profile_id = '${P_CAIO}' and idempotency_key = 'chave-aaaa-3'`);
    await as("service_role", null, () => q("select finish_scan($1, false)", [r!.id]));
    expect((await reserve(P_CAIO, "chave-aaaa-4"))[0]).toMatchObject({ ok: true, used: 3 });
  });

  it("vira o mês em America/Sao_Paulo (23h do dia 31 ainda é o mês anterior)", async () => {
    expect((await reserve(P_CAIO, "chave-bbbb-1", "2026-12-31T23:30:00-03:00"))[0]).toMatchObject({ ok: false });
    expect((await reserve(P_CAIO, "chave-bbbb-1", "2027-01-01T00:10:00-03:00"))[0]).toMatchObject({ ok: true, used: 1 });
  });

  it("cliente não chama reserve_scan nem grava reservas diretamente", async () => {
    await expect(as("authenticated", "33333333-0000-0000-0000-000000000003", () => q(`select * from reserve_scan('${P_CAIO}', 'chave-cccc-1')`))).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", "33333333-0000-0000-0000-000000000003", () => q(`insert into scan_reservations (profile_id, period, idempotency_key) values ('${P_CAIO}', '2026-12', 'chave-dddd-1')`))).rejects.toThrow();
    const own = await as("authenticated", "33333333-0000-0000-0000-000000000003", () => q("select count(*)::int as n from scan_reservations"));
    expect(own[0]!.n).toBeGreaterThan(0);
    const other = await as("authenticated", ALICE, () => q("select count(*)::int as n from scan_reservations"));
    expect(other[0]!.n).toBe(0);
  });
});
