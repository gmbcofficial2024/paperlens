import type { VertexAccountRef } from "../shared/types";
import { VERTEX_TOKEN_URL } from "../shared/vertex";
import { loadVertexAccount, type VertexAccount } from "../shared/vertex-account";

const GRANT = "urn:ietf:params:oauth:grant-type:jwt-bearer";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function assertion(account: VertexAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const encoder = new TextEncoder();
  const encoded = (value: object) => base64url(encoder.encode(JSON.stringify(value)));
  const header = encoded({alg: "RS256", typ: "JWT"});
  const claims = encoded({
    iss: account.email, aud: VERTEX_TOKEN_URL, scope: SCOPE, iat: now, exp: now + 3600,
  });
  const unsigned = header + "." + claims;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", account.key, encoder.encode(unsigned));
  return unsigned + "." + base64url(new Uint8Array(signature));
}

interface Token {
  accessToken: string;
  expires: number;
}

async function exchange(account: VertexAccount): Promise<Token> {
  let response: Response;
  const start = Date.now();
  try {
    response = await fetch(VERTEX_TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({grant_type: GRANT, assertion: await assertion(account)}),
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error("Vertex authentication failed. Check network access and the Google OAuth permission in Settings.");
  }
  // Never forward Google error descriptions, assertions or tokens to the page.
  if (!response.ok) {
    throw new Error("Vertex authentication failed (HTTP " + response.status + "). Check the key and system clock.");
  }
  const token = await response.json().catch(() => null);
  if (typeof token?.access_token !== "string" || !/^[\x21-\x7E]+$/.test(token.access_token) ||
      !Number.isFinite(token.expires_in) || token.expires_in <= 0) {
    throw new Error("Vertex authentication failed. Invalid Google OAuth token response.");
  }
  return {accessToken: token.access_token, expires: start + Math.min(token.expires_in, 3600) * 1000};
}

// Only one account is active. Concurrent paragraphs share one exchange, and
// cancelling one paragraph must not cancel the exchange for the others.
export function createVertexAuth(load = loadVertexAccount) {
  let active: {id: string; projectId: string; pending: Promise<Token>; token?: Token} | undefined;
  return {
    clear() { active = undefined; },
    async authorize(ref: VertexAccountRef) {
      if (!active || active.id !== ref.id || active.projectId !== ref.projectId ||
          (active.token && active.token.expires <= Date.now() + 60000)) {
        active = {id: ref.id, projectId: ref.projectId, pending: load(ref).then(exchange)};
      }
      const entry = active;
      try {
        entry.token = await entry.pending;
        if (active !== entry) throw new Error("Vertex account changed. Try again.");
        return {projectId: ref.projectId, accessToken: entry.token.accessToken};
      } catch (error) {
        if (active === entry) active = undefined;
        throw error;
      }
    },
  };
}
