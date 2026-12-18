// The entity schemas in base44/entities/*.jsonc stay the single source of
// truth: their defaults fill new records, their field rules (`"rls": { "write":
// false }`) keep server-only fields out of the app's hands, and their limits
// (types, enums, maxLength, maxItems, minimum/maximum) are checked on every
// write the app sends.

// deno-lint-ignore no-explicit-any
type Json = any
export type Schema = { name: string; properties: Record<string, Json>; rls?: Json }

const DIR = new URL('../../base44/entities/', import.meta.url)

// JSONC: drop // and /* */ comments outside strings, and trailing commas.
export function parseJsonc(text: string) {
  let out = '', inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i], n = text[i + 1]
    if (inString) {
      out += c
      if (c === '\\') out += text[++i]
      else if (c === '"') inString = false
    } else if (c === '"') { inString = true; out += c }
    else if (c === '/' && n === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n' }
    else if (c === '/' && n === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i++ }
    else out += c
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'))
}

export async function loadSchemas(): Promise<Record<string, Schema>> {
  const out: Record<string, Schema> = {}
  for await (const f of Deno.readDir(DIR)) {
    if (!f.name.endsWith('.jsonc')) continue
    const s = parseJsonc(await Deno.readTextFile(new URL(f.name, DIR))) as Schema
    out[s.name] = s
  }
  return out
}

// Defaults for a new record (top level, and one level into objects).
export function withDefaults(schema: Schema, data: Record<string, Json>) {
  const out = { ...data }
  for (const [k, p] of Object.entries(schema.properties)) {
    if (out[k] === undefined && p.default !== undefined) out[k] = structuredClone(p.default)
    if (p.type === 'object' && p.properties && out[k] && typeof out[k] === 'object') {
      for (const [k2, p2] of Object.entries(p.properties as Record<string, Json>)) {
        if (out[k][k2] === undefined && p2.default !== undefined) out[k] = { ...out[k], [k2]: structuredClone(p2.default) }
      }
    }
  }
  return out
}

const SYSTEM = new Set(['id', 'created_date', 'updated_date', 'created_by'])

// What the app may write: known fields only, never the server-only ones.
export function appWritable(schema: Schema, data: Record<string, Json>) {
  const out: Record<string, Json> = {}
  for (const [k, v] of Object.entries(data ?? {})) {
    const p = Object.hasOwn(schema.properties, k) ? schema.properties[k] : null
    if (!p || SYSTEM.has(k) || p.rls?.write === false) continue
    out[k] = v
  }
  return out
}

const typeOf = (v: Json) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v)
const typeOk = (want: string | string[], v: Json) => {
  const t = typeOf(v)
  return ([] as string[]).concat(want).some((w) => w === t || (w === 'number' && t === 'integer'))
}

// Checks a value against the schema subset the entity files use. Returns the
// first problem, or null. Unknown nested keys are allowed (as Base44 did).
export function check(p: Json, v: Json, at: string): string | null {
  // null means "not set", as on Base44 (the app sends gift: null on a new order).
  if (v === undefined || v === null) return null
  if (p.type && !typeOk(p.type, v)) return `${at} should be ${[].concat(p.type).join(' or ')}`
  if (p.enum && !p.enum.includes(v)) return `${at} isn't one of the allowed values`
  if (typeof v === 'string') {
    if (p.maxLength != null && v.length > p.maxLength) return `${at} is too long (${p.maxLength} characters at most)`
    if (p.minLength != null && v.length < p.minLength) return `${at} is too short`
    // Fields without their own limit still get one.
    if (v.length > 5000) return `${at} is too long`
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return `${at} isn't a number`
    if (p.minimum != null && v < p.minimum) return `${at} is too small`
    if (p.maximum != null && v > p.maximum) return `${at} is too large`
  }
  if (Array.isArray(v)) {
    if (p.maxItems != null && v.length > p.maxItems) return `${at} has too many items`
    if (v.length > 200) return `${at} has too many items`
    for (let i = 0; i < v.length; i++) {
      const problem = p.items ? check(p.items, v[i], `${at}[${i}]`) : null
      if (problem) return problem
    }
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const entries = Object.entries(v)
    if (entries.length > 50) return `${at} has too many fields`
    for (const k of p.required ?? []) if (v[k] === undefined) return `${at}.${k} is required`
    for (const [k, x] of entries) {
      // Known fields by their rules; unknown ones (allowed, as on Base44) by the general limits.
      const rule = p.properties && Object.hasOwn(p.properties, k) ? p.properties[k] : {}
      const problem = check(rule, x, `${at}.${k}`)
      if (problem) return problem
    }
  }
  return null
}

export function checkRecord(schema: Schema, data: Record<string, Json>, creating: boolean) {
  if (creating) for (const k of (schema as Json).required ?? []) if (data[k] === undefined) return `${k} is required`
  for (const [k, v] of Object.entries(data)) {
    if (!Object.hasOwn(schema.properties, k)) return `${k} isn't a field`
    const problem = check(schema.properties[k], v, k)
    if (problem) return problem
  }
  return null
}
