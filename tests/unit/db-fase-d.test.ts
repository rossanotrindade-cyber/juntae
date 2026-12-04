/** Migração da Fase D no PGlite: fila de atendimento atômica, RLS de conversas, assinaturas, flags travadas. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const CLIENT = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const AGENT1 = "aaaa0000-0000-0000-0000-000000000001";
const AGENT2 = "aaaa0000-0000-0000-0000-000000000002";
const SUPER = "aaaa0000-0000-0000-0000-000000000003";
const P_CLIENT = "cccccccc-0000-0000-0000-000000000001";
const P_OTHER = "cccccccc-0000-0000-0000-000000000002";
const CONV = "dddddddd-0000-0000-0000-000000000001";
let db: PGlite;

async function as<T>(role: "anon" | "authenticated" | "service_role", sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${role};`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
}
const q = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync(path.resolve("supabase/tests/supabase-shim.sql"), "utf8"));
  const dir = path.resolve("supabase/migrations");
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(path.join(dir, f), "utf8"));
  await db.exec(`
    insert into modalities (id, name, rules, rules_version) values ('mega-sena', 'Mega-Sena', '{}', 'v') on conflict do nothing;
    insert into profiles (id, auth_id, name, phone_e164, phone_verified_at, adult_declared_at, terms_version, privacy_version)
      values ('${P_CLIENT}', '${CLIENT}', 'Cliente', '+5511987654321', now(), now(), 't', 'p'),
             ('${P_OTHER}', '${OTHER}', 'Outro', '+5521999990000', now(), now(), 't', 'p');
    insert into staff_members values ('${AGENT1}', 'attendant', true, now()), ('${AGENT2}', 'attendant', true, now()), ('${SUPER}', 'supervisor', true, now());
    insert into pools (id, modality_id, title, contest_number, draw_date, availability, description, published)
      values ('demo', 'mega-sena', 'Bolão demo', 10, '2026-12-05', 'disponivel', 'x', true),
             ('rascunho', 'mega-sena', 'Rascunho', 11, '2026-12-06', 'disponivel', 'x', false);
    insert into feature_flags (key, enabled, locked) values ('realCheckout', false, true), ('resultNotifications', true, false);
  `);
}, 60_000);
afterAll(async () => db?.close());

describe("atendimento", () => {
  it("cliente abre conversa própria; não abre em nome de outro", async () => {
    await as("authenticated", CLIENT, () => q(`insert into conversations (id, profile_id, pool_id) values ('${CONV}', '${P_CLIENT}', 'demo')`));
    await expect(as("authenticated", CLIENT, () => q(`insert into conversations (profile_id, pool_id) values ('${P_OTHER}', 'demo')`))).rejects.toThrow();
  });

  it("fila dupla: só um atendente assume", async () => {
    const a = await as("authenticated", AGENT1, () => q(`select claim_conversation('${CONV}') as ok`));
    const b = await as("authenticated", AGENT2, () => q(`select claim_conversation('${CONV}') as ok`));
    expect([a[0]!.ok, b[0]!.ok]).toEqual([true, false]);
    await expect(as("authenticated", OTHER, () => q(`select claim_conversation('${CONV}')`))).rejects.toThrow(/sem_permissao/);
  });

  it("RLS: outro cliente e outro atendente não leem a conversa atribuída; supervisor lê", async () => {
    expect(await as("authenticated", OTHER, () => q("select id from conversations"))).toEqual([]);
    expect(await as("authenticated", AGENT2, () => q("select id from conversations"))).toEqual([]);
    expect(await as("authenticated", SUPER, () => q("select id from conversations"))).toHaveLength(1);
    expect(await as("authenticated", CLIENT, () => q("select id from conversations"))).toHaveLength(1);
  });

  it("mensagens: só participantes escrevem; atendente não responde conversa alheia; ninguém se passa por outro", async () => {
    await as("authenticated", CLIENT, () => q(`insert into messages (conversation_id, author, author_auth_id, body) values ('${CONV}', 'user', '${CLIENT}', 'Oi')`));
    await as("authenticated", AGENT1, () => q(`insert into messages (conversation_id, author, author_auth_id, body) values ('${CONV}', 'agent', '${AGENT1}', 'Olá')`));
    await expect(as("authenticated", AGENT2, () => q(`insert into messages (conversation_id, author, author_auth_id, body) values ('${CONV}', 'agent', '${AGENT2}', 'x')`))).rejects.toThrow();
    await expect(as("authenticated", CLIENT, () => q(`insert into messages (conversation_id, author, author_auth_id, body) values ('${CONV}', 'agent', '${CLIENT}', 'x')`))).rejects.toThrow();
    expect(await as("authenticated", OTHER, () => q("select id from messages"))).toEqual([]);
  });

  it("transferência só pelo responsável/supervisor e sempre registrada", async () => {
    await expect(as("authenticated", AGENT2, () => q(`select transfer_conversation('${CONV}', '${AGENT2}')`))).rejects.toThrow(/sem_permissao/);
    await expect(as("authenticated", AGENT1, () => q(`select transfer_conversation('${CONV}', '${OTHER}')`))).rejects.toThrow(/destino_invalido/);
    await as("authenticated", AGENT1, () => q(`select transfer_conversation('${CONV}', '${AGENT2}')`));
    const ev = await as("authenticated", SUPER, () => q("select kind, to_agent_auth_id from queue_events order by id"));
    expect(ev.map((e) => e.kind)).toEqual(["assumida", "transferida"]);
    expect(await as("authenticated", AGENT2, () => q("select id from conversations"))).toHaveLength(1);
  });

  it("conversa não é alterada diretamente pelo cliente (sem escalada)", async () => {
    await as("authenticated", CLIENT, () => q(`update conversations set state = 'encerrado', agent_auth_id = '${CLIENT}'`));
    const [c] = await q(`select state, agent_auth_id from conversations where id = '${CONV}'`);
    expect(c).toMatchObject({ state: "em_atendimento", agent_auth_id: AGENT2 });
  });
});

describe("assinaturas, bolões, flags e métricas", () => {
  it("webhook_events: id externo único (idempotência)", async () => {
    await q(`insert into webhook_events (external_id, payload_hash, type, outcome) values ('evt_1', 'h', 'payment.approved', 'applied')`);
    await expect(q(`insert into webhook_events (external_id, payload_hash, type, outcome) values ('evt_1', 'h', 'payment.approved', 'applied')`)).rejects.toThrow();
  });
  it("cliente não cria assinatura para si nem lê eventos do provedor", async () => {
    await expect(as("authenticated", CLIENT, () => q(`insert into subscriptions (provider_ref, profile_id, product, status, last_event_at) values ('s1', '${P_CLIENT}', 'juntae-plus-mensal', 'active', now())`))).rejects.toThrow();
    expect(await as("authenticated", CLIENT, () => q("select * from webhook_events"))).toEqual([]);
  });
  it("visitante vê só bolões publicados; atendente não edita bolão", async () => {
    expect((await as("anon", null, () => q("select id from pools where id not like 'demo-%'"))).map((r) => r.id)).toEqual(["demo"]);
    await as("authenticated", AGENT1, () => q(`update pools set title = 'Hack' where id = 'demo'`));
    expect((await q("select title from pools where id = 'demo'"))[0]!.title).toBe("Bolão demo");
  });
  it("flag travada não muda nem por admin; flag livre muda com permissão", async () => {
    await db.exec(`insert into staff_members values ('${OTHER}', 'admin', true, now())`);
    await expect(as("authenticated", OTHER, () => q(`update feature_flags set enabled = true where key = 'realCheckout'`))).rejects.toThrow(/travada/);
    await as("authenticated", OTHER, () => q(`update feature_flags set enabled = false where key = 'resultNotifications'`));
    expect((await q("select enabled from feature_flags where key = 'resultNotifications'"))[0]!.enabled).toBe(false);
    await as("authenticated", AGENT1, () => q(`update feature_flags set enabled = true where key = 'resultNotifications'`));
    expect((await q("select enabled from feature_flags where key = 'resultNotifications'"))[0]!.enabled).toBe(false);
  });
  it("analytics recusa dados pessoais e notificações não duplicam", async () => {
    await expect(q(`insert into analytics_events (name, actor, props) values ('visita', 'a:x', '{"phone":"1"}')`)).rejects.toThrow();
    await expect(q(`insert into analytics_events (name, actor) values ('compra_de_cota', 'a:x')`)).rejects.toThrow();
    await q(`insert into notifications_sent (profile_id, modality_id, contest_number) values ('${P_CLIENT}', 'mega-sena', 10)`);
    await expect(q(`insert into notifications_sent (profile_id, modality_id, contest_number) values ('${P_CLIENT}', 'mega-sena', 10)`)).rejects.toThrow();
  });
  it("todas as tabelas novas têm RLS habilitado e forçado", async () => {
    const r = await q(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and (not c.relrowsecurity or not c.relforcerowsecurity)`);
    expect(r).toEqual([]);
  });
});
