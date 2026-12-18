// In-memory Base44: entities with filter/create/update/delete/get, and a signed-in user.
let n = 0
export function table() {
  const rows: any[] = []
  return {
    rows,
    filter: async (q: Record<string, unknown>) => rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)).map((r) => ({ ...r })),
    create: async (f: any) => { const r = { id: `r${String(++n).padStart(4, '0')}`, ...f }; rows.push(r); return { ...r } },
    update: async (id: string, f: any) => { const r = rows.find((x) => x.id === id); Object.assign(r, f); return { ...r } },
    delete: async (id: string) => { const i = rows.findIndex((x) => x.id === id); if (i >= 0) rows.splice(i, 1) },
    get: async (id: string) => rows.find((x) => x.id === id),
  }
}
export const db = { Purchase: table(), Order: table(), Usage: table() }
export const state: { user: any } = { user: null }
export function createClientFromRequest(_req: Request) {
  return { auth: { me: async () => { if (!state.user) throw new Error('401'); return state.user } }, entities: db, asServiceRole: { entities: db } }
}
