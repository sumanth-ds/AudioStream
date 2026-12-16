import { JwtInfo } from "../types/realtime";

/**
 * Safely decode the payload of a JWT token (client-side inspection only).
 * Supports tokens with or without a leading "Bearer " prefix.
 */
export function inspectJwt(rawToken: string): JwtInfo {
  const cleaned = rawToken.trim().replace(/^bearer\s+/i, "").trim();
  if (!cleaned) {
    return { validFormat: false };
  }

  const parts = cleaned.split(".");
  if (parts.length !== 3) {
    return { validFormat: false };
  }

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const json = atob(padded);
    const payload = JSON.parse(json) as Record<string, unknown>;

    const profile = payload["https://api.openai.com/profile"] as
      | Record<string, unknown>
      | undefined;

    const email =
      (typeof profile?.email === "string" ? profile.email : undefined) ??
      (typeof payload.email === "string" ? payload.email : undefined);

    const name =
      (typeof profile?.name === "string" ? profile.name : undefined) ??
      (typeof payload.name === "string" ? payload.name : undefined);

    const sub = typeof payload.sub === "string" ? payload.sub : undefined;
    const exp = typeof payload.exp === "number" ? payload.exp : undefined;

    let isExpired: boolean | undefined;
    let expiresAtLabel: string | undefined;
    if (exp !== undefined) {
      const expMs = exp * 1000;
      isExpired = Date.now() >= expMs;
      expiresAtLabel = new Date(expMs).toLocaleString();
    }

    return {
      validFormat: true,
      email,
      name,
      sub,
      exp,
      isExpired,
      expiresAtLabel,
    };
  } catch {
    return { validFormat: false };
  }
}
