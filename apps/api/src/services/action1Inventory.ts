import { z } from 'zod';

const allowedHosts = ['app.action1.com', 'app.na-2.action1.com', 'app.eu.action1.com', 'app.uk.action1.com', 'app.au.action1.com'] as const;
const entry = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  label: z.string().trim().min(1).max(100),
  orgId: z.string().uuid(),
  host: z.enum(allowedHosts),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
}).strict();
const config = z.array(entry).max(20).superRefine((entries, ctx) => {
  for (const field of ['id', 'orgId', 'clientId'] as const) {
    if (new Set(entries.map(e => e[field].toLowerCase())).size !== entries.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Configuration Action1 non unique' });
    }
  }
});
type Entry = z.infer<typeof entry>;
const resultPage = z.object({ items: z.array(z.unknown()), next_page: z.string() });
const endpoint = z.object({
  id: z.string().min(1), organization_id: z.string().uuid(),
  name: z.string().min(1), platform: z.enum(['Windows', 'Mac', 'Linux']),
  status: z.string().optional(), last_seen: z.string().optional(),
  missing_updates: z.object({ critical: z.number().int().nonnegative(), other: z.number().int().nonnegative() }).optional(),
});
const tokenResponse = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
export class InventoryError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function badProvider(): never {
  throw new InventoryError(502, 'Réponse Action1 inattendue. Aucune donnée affichée.');
}
export function loadAction1Config(raw = process.env.ACTION1_INVENTORY_ORGS): Entry[] {
  if (!raw) return [];
  try { return config.parse(JSON.parse(raw)); } catch {
    throw new InventoryError(503, 'Configuration du parc Action1 invalide.');
  }
}

export interface ManagedPc {
  id: string; name: string; status: string | null; lastSeen: string | null;
  critical: number | null; other: number | null;
}
export interface Inventory {
  organization: { id: string; label: string }; fetchedAt: string; pcs: ManagedPc[];
}

/** One scoped credential per client organization; read-only, no endpoint commands. */
export function createAction1Inventory(
  getConfig = loadAction1Config, http: typeof fetch = fetch,
) {
  // Config is static while the server runs; a new stack/restart clears credentials and cache.
  let entries: Entry[] | undefined;
  const organizations = () => entries ??= getConfig();
  const tokens = new Map<string, { value: string; until: number }>();
  const cache = new Map<string, { value: Inventory; until: number }>();
  const inflight = new Map<string, Promise<Inventory>>();
  const retryUntil = new Map<string, number>();
  let requestTimes: number[] = [];

  async function request(url: string, init: RequestInit, org: Entry) {
    if ((retryUntil.get(org.id) ?? 0) > Date.now()) {
      throw new InventoryError(503, 'Action1 demande de patienter avant actualisation.');
    }
    requestTimes = requestTimes.filter(t => t > Date.now() - 60_000);
    // Shared ceiling, including token calls. No fan-out to individual PCs.
    if (requestTimes.length >= 25) throw new InventoryError(503, 'Limite de consultation atteinte. Réessayez dans une minute.');
    requestTimes.push(Date.now());
    let res: Response;
    try { res = await http(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(12_000) }); }
    catch { throw new InventoryError(502, 'Action1 ne répond pas. Réessayez plus tard.'); }
    if (res.status === 429) {
      retryUntil.set(org.id, Date.now() + 60_000);
      throw new InventoryError(503, 'Action1 demande de patienter avant actualisation.');
    }
    if (res.status === 401 || res.status === 403) {
      tokens.delete(org.id);
      throw new InventoryError(502, 'Identifiants ou droits Action1 à vérifier.');
    }
    if (!res.ok) throw new InventoryError(502, 'Action1 ne répond pas correctement.');
    try { return await res.json() as unknown; } catch { return badProvider(); }
  }
  async function access(org: Entry) {
    const existing = tokens.get(org.id);
    if (existing && existing.until > Date.now()) return existing.value;
    const payload = await request(`https://${org.host}/api/3.0/oauth2/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: org.clientId, client_secret: org.clientSecret }),
    }, org);
    const parsed = tokenResponse.safeParse(payload);
    if (!parsed.success) return badProvider();
    const { access_token, expires_in } = parsed.data;
    tokens.set(org.id, { value: access_token, until: Date.now() + Math.max(0, expires_in - 60) * 1000 });
    return access_token;
  }
  async function read(org: Entry): Promise<Inventory> {
    const bearer = await access(org);
    const pcs: ManagedPc[] = [];
    const seen = new Set<string>();
    let from = 0;
    for (let page = 0; page < 10; page++) {
      // Do not follow provider pagination URLs: always reconstruct org-bound URL.
      const qs = new URLSearchParams({ limit: '100', from: String(from), fields: 'missing_updates' });
      const raw = await request(`https://${org.host}/api/3.0/endpoints/managed/${org.orgId}?${qs}`,
        { method: 'GET', headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json' } }, org);
      const parsed = resultPage.safeParse(raw);
      if (!parsed.success) return badProvider();
      for (const item of parsed.data.items) {
        const pc = endpoint.safeParse(item);
        // Fail closed on unexpected organization, repeated endpoint or changed data shape.
        if (!pc.success || pc.data.organization_id.toLowerCase() !== org.orgId.toLowerCase() || seen.has(pc.data.id)) return badProvider();
        seen.add(pc.data.id);
        if (pc.data.platform !== 'Windows') continue;
        pcs.push({ id: pc.data.id, name: pc.data.name, status: pc.data.status ?? null, lastSeen: pc.data.last_seen ?? null,
          critical: pc.data.missing_updates?.critical ?? null, other: pc.data.missing_updates?.other ?? null });
      }
      if (!parsed.data.next_page) return { organization: { id: org.id, label: org.label }, fetchedAt: new Date().toISOString(), pcs };
      if (!parsed.data.items.length) return badProvider();
      from += parsed.data.items.length;
    }
    throw new InventoryError(502, 'Parc trop volumineux pour ce pilote. Aucune liste partielle.');
  }
  return {
    list: () => organizations().map(({ id, label }) => ({ id, label })),
    async inventory(id: string): Promise<Inventory> {
      const org = organizations().find(e => e.id === id);
      if (!org) throw new InventoryError(404, 'Organisation Action1 non configurée.');
      const saved = cache.get(id);
      if (saved && saved.until > Date.now()) return saved.value;
      const pending = inflight.get(id);
      if (pending) return pending;
      const task = read(org).then(value => {
        cache.set(id, { value, until: Date.now() + 60_000 });
        return value;
      }).finally(() => inflight.delete(id));
      inflight.set(id, task);
      return task;
    },
  };
}
