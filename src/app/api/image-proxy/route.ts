function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local")) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;

  const firstOctet = Number(ipv4Match[1]);
  const secondOctet = Number(ipv4Match[2]);
  if (firstOctet > 255 || secondOctet > 255) return true;

  return (
    firstOctet === 10 ||
    (firstOctet === 192 && secondOctet === 168) ||
    (firstOctet === 172 && secondOctet >= 16 && secondOctet <= 31) ||
    firstOctet === 127
  );
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const target = requestUrl.searchParams.get("url");

  if (!target) {
    return Response.json({ error: "Missing image URL." }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return Response.json({ error: "Invalid image URL." }, { status: 400 });
  }

  if (!["http:", "https:"].includes(parsed.protocol) || isBlockedHost(parsed.hostname)) {
    return Response.json({ error: "Unsupported image URL." }, { status: 400 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: { Accept: "image/*,*/*;q=0.8" },
      next: { revalidate: 3600 }
    });

    if (!upstream.ok) {
      return Response.json({ error: `Image fetch failed: ${upstream.status}` }, { status: 502 });
    }

    return new Response(await upstream.arrayBuffer(), {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/octet-stream",
        "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400"
      }
    });
  } catch {
    return Response.json({ error: "Unable to fetch image." }, { status: 500 });
  }
}
