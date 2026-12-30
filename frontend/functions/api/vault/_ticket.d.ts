export function decodeTicket(token: string): Record<string, unknown> | null;
export function patronHex(npub: string): string;
export function r2KeyAllowed(r2Key: string, patronNpub: string, officeId: string, docId: string): boolean;
export function verifyTicket(input: {
  ticket: string | Record<string, unknown>;
  method: string;
  officeId: string;
  docId: string;
  patronNpub: string;
  r2Key: string;
  operatorPubkey: string;
  now?: number;
}): Promise<{ ok: boolean; status?: number; message?: string; method?: string; exp?: number }>;
export function parseVaultPath(pathname: string): {
  patronNpub: string;
  officeId: string;
  docId: string;
  filename: string;
  r2Key: string;
} | null;
export function plain(message: string, status: number): Response;
