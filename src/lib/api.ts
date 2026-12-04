/** Chamada JSON ao próprio backend (mesma origem, cookies de sessão httpOnly). */
export async function postJson<T = Record<string, unknown>>(url: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  let data = {} as T;
  try { data = (await res.json()) as T; } catch { /* corpo vazio */ }
  return { status: res.status, data };
}
