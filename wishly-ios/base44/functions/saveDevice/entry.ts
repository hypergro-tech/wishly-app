// Keeps a phone's push address once it allows notifications, so Wishly can
// send news and offers to everyone who agreed, not only to buyers (Kakuli,
// 28 Nov 2026). No account needed; when signed in, the account is noted too.
// POST { token, install, permission, offers, time_zone } -> { ok }

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'

import { overLimit } from '../../shared/limits.ts'

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export default async function (req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const token = str(body?.token, 200)
    const install = str(body?.install, 64)
    if (!/^ExponentPushToken\[[A-Za-z0-9_-]+\]$/.test(token) || !/^[A-Za-z0-9-]{8,64}$/.test(install)) {
      return Response.json({ error: 'Not a push address' }, { status: 400 })
    }
    const permission = ['full', 'quiet', 'off'].includes(body?.permission) ? body.permission : 'quiet'

    const base44 = createClientFromRequest(req)
    const admin = base44.asServiceRole
    const limited = await overLimit(admin, `install:${install}`, 'saveDevice')
    if (limited) return Response.json({ error: limited }, { status: 429 })

    const user = await base44.auth.me().catch(() => null)
    const bought = user?.email ? ((await admin.entities.Purchase.filter({ buyer: user.email })) || []).length > 0 : undefined
    const fields = {
      token,
      install,
      permission,
      offers: body?.offers !== false,
      time_zone: str(body?.time_zone, 64),
      last_seen: new Date().toISOString(),
      ...(user?.email ? { buyer: user.email } : {}),
      ...(bought !== undefined ? { bought } : {}),
    }
    const [existing] = (await admin.entities.Device.filter({ token })) || []
    if (existing) await admin.entities.Device.update(existing.id, fields)
    else await admin.entities.Device.create(fields)
    return Response.json({ ok: true })
  } catch (error) {
    console.error('saveDevice failed', error)
    return Response.json({ error: 'Something went wrong.' }, { status: 500 })
  }
}
