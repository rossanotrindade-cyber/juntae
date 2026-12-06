/** Repositório do segundo fator: mesmo contrato em memória, PGlite e Postgres real (TEST_POSTGRES_URL). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allBackends } from "../support/backends";
import { MemoryMfaRepo, PgMfaRepo, type MfaRepo } from "@/server/mfa/service";
import { LEGAL_VERSIONS } from "@/server/auth/policy";

for (const backend of allBackends()) {
  describe(`segundo fator · ${backend.name}`, () => {
    beforeAll(() => backend.setup(), 60_000);
    afterAll(() => backend.teardown());

    it("cadastro pendente, ativação única, anti-replay e remoção", async () => {
      const s = await backend.fresh();
      const otp = await s.auth.start("(11) 96666-0001", "198.51.100.9");
      const v = await s.auth.verify("(11) 96666-0001", (otp as { devCode: string }).devCode);
      const r = await s.auth.completeSignup({ ticket: (v as { ticket: string }).ticket, name: "Ana", adult: true, termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy });
      const id = (r as { profile: { id: string } }).profile.id;
      const repo: MfaRepo = s.sql ? new PgMfaRepo(s.sql) : new MemoryMfaRepo();
      expect(await repo.putPending(id, "v1.a.b.c")).toBe(true);
      expect(await repo.putPending(id, "v1.d.e.f")).toBe(true); // pendente pode ser refeito
      expect(await repo.enable(id, 100, Date.now())).toBe(true);
      expect(await repo.enable(id, 101, Date.now())).toBe(false);
      expect(await repo.putPending(id, "v1.x.y.z")).toBe(false); // ativo não é substituído
      expect((await repo.get(id))?.secretSealed).toBe("v1.d.e.f");
      expect(await repo.useStep(id, 100)).toBe(false); // passo já usado
      expect(await repo.useStep(id, 102)).toBe(true);
      expect(await repo.useStep(id, 101)).toBe(false);
      expect(await repo.remove(id)).toBe(true);
      expect(await repo.get(id)).toBeNull();
    });
  });
}

for (const backend of allBackends().filter((b) => b.name !== "memória" && b.name !== "memoria")) {
  describe(`trilha de auditoria somente-inclusão · ${backend.name}`, () => {
    beforeAll(() => backend.setup(), 60_000);
    afterAll(() => backend.teardown());
    it("registro não pode ser alterado nem apagado", async () => {
      const s = await backend.fresh();
      if (!s.sql) return;
      await s.sql.query("insert into audit_log (actor, action, entity, entity_id) values ('teste', 'x', 'y', 'z')");
      await expect(s.sql.query("update audit_log set action = 'apagado'")).rejects.toThrow(/somente-inclusão/);
      await expect(s.sql.query("delete from audit_log")).rejects.toThrow(/somente-inclusão/);
    });
  });
}
