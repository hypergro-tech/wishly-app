// Song jobs: making a song takes minutes, longer than a browser should wait,
// so the request puts a job on the Cloud Tasks queue and returns at once. Cloud
// Tasks then calls /api/tasks/<name> on this service (signed as the service's
// own account), which runs the job with up to 6 minutes to finish. Nothing
// runs, and nothing is charged, while the queue is empty.
import { PROJECT, QUEUE, REGION, SELF_URL, SERVICE_ACCOUNT, google } from './gcp.ts'
import type { User } from './auth.ts'

export type Job = { user: User; body: unknown }

// `id` names the task: Cloud Tasks drops a second task with the same name.
export async function enqueue(name: string, job: Job, id?: string) {
  const body = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(job))))
  await google(`https://cloudtasks.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/queues/${QUEUE}/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      task: {
        ...(id ? { name: `projects/${PROJECT}/locations/${REGION}/queues/${QUEUE}/tasks/${name}-${id.replace(/[^A-Za-z0-9_-]/g, '_')}` } : {}),
        // makeSong expects to finish within 6 minutes (its RUN_MS), as on Base44.
        dispatchDeadline: '360s',
        httpRequest: {
          httpMethod: 'POST',
          url: `${SELF_URL}/api/tasks/${name}`,
          headers: { 'content-type': 'application/json' },
          body,
          oidcToken: { serviceAccountEmail: SERVICE_ACCOUNT, audience: SELF_URL },
        },
      },
    }),
  // Already queued (same name, 409): nothing more to do.
  }).catch((e) => { if ((e as { status?: number }).status !== 409) throw e })
}
