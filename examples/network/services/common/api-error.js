export class APIError extends Error {
  name = "APIError";

  constructor(service, status, statusText, detail) {
    super(`${service} API Error: ${status} ${statusText ?? ""}`.trim());

    this.status = status;
    this.statusText = statusText;
    this.detail = detail;
  }
}

export function parseTranscript(service, { status, statusText, body }, raw) {
  const success = status >= 200 && status < 300;
  let result;
  try {
    result = JSON.parse(body);
  } catch {
    if (success)
      throw new SyntaxError(`${service}: invalid JSON (HTTP ${status})`);
    result = body;
  }
  if (!success)
    throw new APIError(
      service,
      status,
      statusText,
      result?.detail ?? result?.error ?? result,
    );
  if (raw) return result;
  if (typeof result?.text !== "string")
    throw new TypeError(`${service}: missing transcript text`);
  return result.text;
}
