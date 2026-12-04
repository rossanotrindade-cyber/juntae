import { describe, expect, it } from "vitest";
import { normalizeBrazilianWhatsApp, maskPhone } from "@/server/auth/phone";
import { validateName } from "@/server/auth/service";

describe("WhatsApp brasileiro", () => {
  it.each([
    ["(11) 98765-4321", "+5511987654321"],
    ["+55 21 99999 0000", "+5521999990000"],
    ["011987654321", "+5511987654321"],
    ["5585988887777", "+5585988887777"],
  ])("%s → %s", (input, e164) => {
    const r = normalizeBrazilianWhatsApp(input);
    expect(r.ok && r.e164).toBe(e164);
  });
  it.each(["1198765432", "(20) 98765-4321", "(11) 3876-5432", "abc", "", "+1 415 555 0100"])("rejeita %s", (input) => {
    expect(normalizeBrazilianWhatsApp(input).ok).toBe(false);
  });
  it("mascara para exibição", () => expect(maskPhone("+5511987654321")).toBe("(11) 9••••-4321"));
});

describe("nome", () => {
  it("valida", () => {
    expect(validateName("Maria da Silva")).toBeNull();
    expect(validateName("M")).not.toBeNull();
    expect(validateName("<script>")).not.toBeNull();
    expect(validateName("João 123")).not.toBeNull();
  });
});

/* O ciclo completo (código, cadastro, sessões, rate limit) está em persistencia.test.ts, para memória e banco. */
