export const secrets = { get: (k: string) => (globalThis as any).SECRETS?.[k] }
