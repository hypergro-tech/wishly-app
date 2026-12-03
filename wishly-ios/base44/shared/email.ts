// Emails from Wishly ("your song is ready"), sent over SMTP from the address in
// SMTP_USER (hello@trywishly.co, a Zoho mailbox). Off until the secrets are
// set (`gcloud secrets versions add`): SMTP_USER, SMTP_PASS (a Zoho app
// password), and optionally SMTP_HOST (default smtp.zoho.in) and SMTP_PORT
// (default 465, SSL). The web app's address for links is WISHLY_APP_URL.
import nodemailer from 'npm:nodemailer@6.9.16'
import { secrets } from 'base44:runtime'

import { cleanKey } from './ai.ts'

export const APP_URL = (cleanKey(secrets.get('WISHLY_APP_URL')) ?? 'https://app.trywishly.co').replace(/\/$/, '')

let transport: ReturnType<typeof nodemailer.createTransport> | null = null
function mailer() {
  const user = cleanKey(secrets.get('SMTP_USER'))
  const pass = cleanKey(secrets.get('SMTP_PASS'))
  if (!user || !pass) return null
  const port = Number(cleanKey(secrets.get('SMTP_PORT')) ?? 465)
  transport ??= nodemailer.createTransport({
    host: cleanKey(secrets.get('SMTP_HOST')) ?? 'smtp.zoho.in',
    port,
    secure: port === 465,
    auth: { user, pass },
  })
  return { transport, from: `Wishly <${user}>` }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// "Your song is ready": a short note with one button to the song. True if sent.
export async function sendSongReady(to: string, opts: { name: string; orderId: string; newVersion: boolean }) {
  const m = mailer()
  if (!m || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return false
  const link = `${APP_URL}/song/${encodeURIComponent(opts.orderId)}`
  const subject = opts.newVersion ? `${opts.name}’s new version is ready` : `${opts.name}’s song is ready`
  const text = `${subject}.\n\nListen, read the lyrics and check every name before you give it:\n${link}\n\nWishly · hello@trywishly.co`
  const html = `<!doctype html><html><body style="margin:0;background:#FFF5EB;font-family:Arial,Helvetica,sans-serif;color:#143438">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<div style="font-weight:bold;font-size:20px">✱ wishly<span style="color:#FF6B7A">.</span></div>
<h1 style="font-size:24px;margin:24px 0 8px">${esc(subject)}</h1>
<p style="font-size:16px;line-height:24px;margin:0 0 24px">Listen, read the lyrics and check every name before you give it.</p>
<a href="${link}" style="display:inline-block;background:#FF6B7A;color:#143438;font-weight:bold;text-decoration:none;padding:14px 22px;border-radius:999px">Listen to the song</a>
<p style="font-size:13px;line-height:20px;color:#5B6466;margin:32px 0 0">You’re getting this because you made a song on Wishly. Questions? Reply to this email.</p>
</div></body></html>`
  await m.transport.sendMail({ from: m.from, to, subject, text, html })
  return true
}
