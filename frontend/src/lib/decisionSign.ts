import { defaultSigner } from "@tollbooth-dpyc/web";
import type { LiveDecision } from "./mcp.ts";

export const DECISION_ANSWER_KIND = 24244;

/** The decider's answer as a Nostr event. It repeats the question, so the signature can answer nothing else. */
export async function signDecisionAnswer(decision: LiveDecision, choice: string, note: string) {
  const signer = defaultSigner();
  if (!signer) throw new Error("Sign in with a key that can sign your answer.");
  return signer.signEvent({
    kind: DECISION_ANSWER_KIND,
    created_at: Math.floor(Date.now() / 1000),
    content: JSON.stringify({ request_id: decision.id, question: decision.question, choice, note: note.trim() }),
    tags: [["request_id", decision.id]],
  });
}
