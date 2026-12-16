export interface JwtInfo {
  validFormat: boolean;
  email?: string;
  name?: string;
  sub?: string;
  exp?: number;
  isExpired?: boolean;
  expiresAtLabel?: string;
}

function decodeBase64Url(input: string): string {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    "="
  );
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < padded.length; i++) {
    const ch = padded[i];
    if (ch === "=") break;
    const val = chars.indexOf(ch);
    if (val === -1) continue;
    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return output;
}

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
    const json = decodeBase64Url(parts[1]);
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
