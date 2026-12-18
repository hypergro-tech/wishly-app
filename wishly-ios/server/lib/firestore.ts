// The Wishly database: Firestore (database `wishly`), one collection per
// entity (Order, Purchase, Usage, Device, LyricPreview), spoken to over its
// REST API. Each collection offers what the backend functions used from
// Base44: get, filter (all-equal), list, create, update (top-level merge),
// delete. Records keep Base44's shape: { id, created_date, updated_date,
// created_by, ...fields }.
import { DATABASE, PROJECT, google, GoogleError } from './gcp.ts'

const ROOT = `projects/${PROJECT}/databases/${DATABASE}/documents`
const API = `https://firestore.googleapis.com/v1/${ROOT}`

// deno-lint-ignore no-explicit-any
type Json = any
type Value = Record<string, Json>

export function encode(v: Json): Value {
  if (v === null || v === undefined) return { nullValue: null }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.filter((x) => x !== undefined).map(encode) } }
  if (typeof v === 'object') return { mapValue: { fields: fields(v) } }
  throw new Error(`Can't store a ${typeof v}`)
}

const fields = (o: Record<string, Json>) =>
  Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined).map(([k, x]) => [k, encode(x)]))

export function decode(v: Value): Json {
  if ('nullValue' in v) return null
  if ('booleanValue' in v) return v.booleanValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return v.doubleValue
  if ('stringValue' in v) return v.stringValue
  if ('timestampValue' in v) return v.timestampValue
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode)
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, decode(x as Value)]))
  return null
}

const toRecord = (doc: { name: string; fields?: Record<string, Value> }): Json => ({
  ...Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, x]) => [k, decode(x)])),
  id: doc.name.split('/').pop()!,
})

// Field names in an update mask: plain names pass, anything else is quoted.
const path = (k: string) => (/^[a-zA-Z_][a-zA-Z_0-9]*$/.test(k) ? k : '`' + k.replace(/[`\\]/g, (c) => '\\' + c) + '`')
const okId = (id: string) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)

export class NotFound extends Error {}

export type Collection = ReturnType<typeof collection>

export function collection(name: string) {
  const docUrl = (id: string) => {
    if (!okId(id)) throw new NotFound(`No such ${name}`)
    return `${API}/${name}/${id}`
  }

  async function filter(where: Record<string, Json> = {}, opts: { limit?: number } = {}): Promise<Json[]> {
    const clauses = Object.entries(where).map(([field, value]) =>
      value === null
        ? { unaryFilter: { op: 'IS_NULL', field: { fieldPath: path(field) } } }
        : { fieldFilter: { field: { fieldPath: path(field) }, op: 'EQUAL', value: encode(value) } },
    )
    const query: Json = { from: [{ collectionId: name }] }
    if (clauses.length === 1) query.where = clauses[0]
    if (clauses.length > 1) query.where = { compositeFilter: { op: 'AND', filters: clauses } }
    query.limit = opts.limit ?? 500
    const res = await google(`${API}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery: query }), headers: { 'content-type': 'application/json' } })
    const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, Value> } }[]
    return rows.filter((r) => r.document).map((r) => toRecord(r.document!))
  }

  return {
    async get(id: string) {
      try {
        return toRecord(await (await google(docUrl(id))).json())
      } catch (e) {
        if (e instanceof GoogleError && e.status === 404) throw new NotFound(`No such ${name}`)
        throw e
      }
    },
    filter,
    // Base44's list(sort): newest first for '-created_date'.
    async list(sort?: string, limit?: number) {
      const rows = await filter({}, { limit })
      return sortRows(rows, sort)
    },
    async create(data: Record<string, Json>) {
      const now = new Date().toISOString()
      const { id: _drop, ...rest } = data
      const body = { fields: fields({ ...rest, created_date: now, updated_date: now }) }
      const res = await google(`${API}/${name}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
      return toRecord(await res.json())
    },
    async update(id: string, patch: Record<string, Json>) {
      const { id: _drop, ...rest } = patch
      const data: Record<string, Json> = { ...rest, updated_date: new Date().toISOString() }
      const mask = Object.keys(data).filter((k) => data[k] !== undefined).map((k) => `updateMask.fieldPaths=${encodeURIComponent(path(k))}`).join('&')
      try {
        const res = await google(`${docUrl(id)}?${mask}&currentDocument.exists=true`, {
          method: 'PATCH', body: JSON.stringify({ fields: fields(data) }), headers: { 'content-type': 'application/json' },
        })
        return toRecord(await res.json())
      } catch (e) {
        if (e instanceof GoogleError && (e.status === 404 || e.status === 400 && /exist/i.test(e.message))) throw new NotFound(`No such ${name}`)
        throw e
      }
    },
    async delete(id: string) {
      await google(docUrl(id), { method: 'DELETE' })
    },
  }
}

export function sortRows(rows: Json[], sort?: string) {
  if (!sort) return rows
  const desc = sort.startsWith('-')
  const key = sort.replace(/^-/, '')
  return [...rows].sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * (desc ? -1 : 1))
}
