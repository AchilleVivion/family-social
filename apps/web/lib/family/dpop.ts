import { createHash, randomBytes } from "node:crypto";
import { JoseKey } from "@atproto/oauth-client-node";

function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

export async function createDpopProof(opts: {
  dpopJwk: Record<string, unknown>;
  method: string;
  url: string;
  nonce?: string | null;
  accessToken?: string;
}): Promise<string> {
  const key = await JoseKey.fromJWK(opts.dpopJwk);
  const publicJwk = { ...key.publicJwk } as Record<string, unknown>;
  delete publicJwk.d;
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
      alg: (publicJwk.alg as string) || "ES256",
      jwk: publicJwk,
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
