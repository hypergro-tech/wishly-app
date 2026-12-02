// Stands in for `npm:@base44/sdk` on Google Cloud, so the backend functions in
// base44/functions run unchanged (server/deno.json maps the import here).
// Only what those functions use is provided:
//   createClientFromRequest(req)
//     .auth.me()                        the signed-in buyer (checked by server/main.ts)
//     .entities.Order.get/filter/update as the buyer: only their own orders,
//                                       never the server-only fields
//     .asServiceRole.entities.<Entity>  full access (Firestore)
//     .asServiceRole.entities.User.delete(id)
//     .asServiceRole.integrations.Core.UploadFile({ file })
import { deleteUser, type User } from '../lib/auth.ts'
import { NotFound, collection } from '../lib/firestore.ts'
import { appWritable, type Schema } from '../lib/schema.ts'
import { deleteOrderFiles, uploadFile } from '../lib/storage.ts'

// main.ts records who each request is from once it has checked them.
const callers = new WeakMap<Request, User>()
export const setCaller = (req: Request, user: User) => callers.set(req, user)
let schemas: Record<string, Schema> = {}
export const useSchemas = (s: Record<string, Schema>) => { schemas = s }

const ENTITIES = ['Order', 'Purchase', 'Usage', 'Device', 'LyricPreview'] as const

function adminEntities() {
  const out: Record<string, unknown> = {}
  for (const name of ENTITIES) {
    const c = collection(name)
    out[name] = name === 'Order'
      // Deleting an order also deletes its song audio.
      ? { ...c, delete: async (id: string) => { await c.delete(id); await deleteOrderFiles(id).catch((e) => console.error('delete audio', id, e)) } }
      : c
  }
  out.User = { delete: (id: string) => deleteUser(id) }
  return out
}

// The buyer's own view of Order (Base44's row rules: created_by = their email).
function buyerOrders(user: User | undefined) {
  const c = collection('Order')
  // deno-lint-ignore no-explicit-any
  const mine = (o: any) => {
    if (!user || !o || o.created_by !== user.email) throw new NotFound('No such Order')
    return o
  }
  return {
    get: async (id: string) => mine(await c.get(id)),
    filter: (where: Record<string, unknown> = {}) => (user ? c.filter({ ...where, created_by: user.email }) : Promise.resolve([])),
    update: async (id: string, patch: Record<string, unknown>) => {
      mine(await c.get(id))
      return c.update(id, appWritable(schemas.Order, patch))
    },
  }
}

// Untyped, like Base44's own client: the functions treat records as any.
// deno-lint-ignore no-explicit-any
export function createClientFromRequest(req: Request): any {
  const user = callers.get(req)
  return {
    auth: {
      me: () => (user ? Promise.resolve(user) : Promise.reject(Object.assign(new Error('Not signed in'), { status: 401 }))),
    },
    entities: { Order: buyerOrders(user) },
    asServiceRole: {
      entities: adminEntities(),
      integrations: { Core: { UploadFile: ({ file }: { file: File }) => uploadFile(file) } },
    },
  }
}
