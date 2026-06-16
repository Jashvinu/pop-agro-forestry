export function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

export function jwtPayload(req: Request): Record<string, unknown> | null {
  const token = bearerToken(req);
  const part = token?.split(".")[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function requireServiceRole(req: Request) {
  const role = jwtPayload(req)?.role;
  if (role !== "service_role") {
    throw new Error("Service role authorization required");
  }
}

