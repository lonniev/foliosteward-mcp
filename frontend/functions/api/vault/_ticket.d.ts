export function canonicalTicket(method: string, officeId: string, docId: string, r2Key: string, exp: number): string;
export function hmacHex(secret: string, payload: string): Promise<string>;
export function verifyTicket(input: {
  secret: string;
  method: string;
  officeId: string;
  docId: string;
  r2Key: string;
  exp: number | string;
  signature: string;
  now?: number;
}): Promise<{ ok: boolean; status?: number; message?: string; method?: string; exp?: number }>;
export function parseVaultPath(pathname: string): { officeId: string; docId: string; filename: string; r2Key: string } | null;
export function plain(message: string, status: number): Response;
