// Stands in for Base44's `base44:runtime`: secrets come from the environment,
// which Cloud Run fills from Secret Manager (see server/deploy.sh).
export const secrets = { get: (name: string) => Deno.env.get(name) }
