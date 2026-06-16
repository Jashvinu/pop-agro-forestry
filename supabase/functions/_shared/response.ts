import { corsHeaders } from "./cors.ts";

export function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Connection": "keep-alive",
      ...headers,
    },
  });
}

export function ok(data: Record<string, unknown> = {}, status = 200, headers: HeadersInit = {}) {
  return json({ success: true, ...data }, status, headers);
}

export function fail(
  message: string,
  status = 500,
  extra: Record<string, unknown> = {},
  headers: HeadersInit = {},
) {
  return json({ success: false, error: { message }, ...extra }, status, headers);
}
