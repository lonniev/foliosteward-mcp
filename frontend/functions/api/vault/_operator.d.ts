export function resetOperatorCache(): void;
export function parseOperatorIdentity(
  value: string,
  pubkey?: string,
): { operator_npub: string; operator_pubkey: string };
export function resolveOperatorIdentity(
  env?: {
    OPERATOR_NPUB?: string;
    OPERATOR_PUBKEY?: string;
    MCP_ORIGIN?: string;
  },
  options?: { now?: number; fetchImpl?: typeof fetch },
): Promise<{ operator_npub: string; operator_pubkey: string }>;
