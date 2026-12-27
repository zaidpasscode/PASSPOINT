export async function onRequest(context) {
  const incoming = new URL(context.request.url);
  const target = new URL(incoming.pathname + incoming.search, "https://passpoint-api.internal");
  const headers = new Headers(context.request.headers);
  // This is a same-origin Pages Function proxy; the browser never calls the Worker cross-origin.
  headers.delete("origin");
  const forwarded = new Request(target, {
    method: context.request.method,
    headers,
    body: ["GET", "HEAD"].includes(context.request.method) ? undefined : context.request.body,
    redirect: "manual",
  });
  return context.env.PASSPOINT_API.fetch(forwarded);
}
