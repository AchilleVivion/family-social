import { createHash, randomBytes } from "node:crypto";
import { JoseKey } from "@atproto/oauth-client-node";

const DPOP_SIGNING_ALGS = ["ES256K", "ES256", "ES384", "ES512"] as const;

function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

function dpopSigningAlg(key: JoseKey): string {
  if (key.alg && key.algorithms.includes(key.alg)) return key.alg;
  const found = DPOP_SIGNING_ALGS.find((alg) => key.algorithms.includes(alg));
  if (!found) {
    throw new Error("The DPoP key cannot sign a proof.");
  }
  return found;
}

export async function createDpopProof(opts: {
  dpopJwk: Record<string, unknown>;
  method: string;
  url: string;
  nonce?: string | null;
  accessToken?: string;
}): Promise<string> {
  const key = await JoseKey.fromJWK(opts.dpopJwk);
  const jwk = key.bareJwk;
  if (!jwk) {
    throw new Error("The DPoP key is missing its public half.");
  }
  const payload: Record<string, unknown> = {
    jti: randomBytes(16).toString("hex"),
    htm: opts.method.toUpperCase(),
    htu: opts.url.split("#")[0]?.split("?")[0],
    iat: Math.floor(Date.now() / 1000),
  };
  if (opts.nonce) payload.nonce = opts.nonce;
  if (opts.accessToken) payload.ath = sha256Base64Url(opts.accessToken);
  return key.createJwt(
    {
      typ: "dpop+jwt",
      alg: dpopSigningAlg(key),
      jwk,
    },
    payload,
  );
}

export async function fetchWithDpop(opts: {
  dpopJwk: Record<string, unknown>;
  url: string;
  init?: RequestInit;
  accessToken?: string;
  scheme?: "DPoP" | "Bearer";
}): Promise<Response> {
  const method = (opts.init?.method ?? "GET").toUpperCase();
  const send = async (nonce?: string | null) => {
    const headers = new Headers(opts.init?.headers);
    headers.set(
      "DPoP",
      await createDpopProof({
        dpopJwk: opts.dpopJwk,
        method,
        url: opts.url,
        nonce,
        accessToken: opts.accessToken,
      }),
    );
    if (opts.accessToken) {
      headers.set("Authorization", `${opts.scheme ?? "DPoP"} ${opts.accessToken}`);
    }
    return fetch(opts.url, { ...opts.init, method, headers });
  };

  const first = await send();
  const nonce = first.headers.get("dpop-nonce");
  if (
    nonce &&
    (first.status === 400 || first.status === 401) &&
    ((await first.clone().text()).includes("use_dpop_nonce") ||
      first.headers.get("www-authenticate")?.includes("use_dpop_nonce"))
  ) {
    return send(nonce);
  }
  return first;
}
