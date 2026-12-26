
const MAX_SIZE = 4 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function isPublicIPv4(ip) {
  const p = ip.split(".").map(Number);

  if (
    p.length !== 4 ||
    p.some(n => !Number.isInteger(n) || n < 0 || n > 255)
  ) return false;

  const [a,b,c] = p;

  if (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 198 && (b === 18 || b === 19))
  ) return false;

  return true;
}

function isPublicIPv6(ip) {
  const value = ip.toLowerCase();

  if (value.startsWith("::ffff:")) return false;

  return /^[23][0-9a-f]{0,3}:/i.test(value);
}

function jsonError(message, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function safeFilename(name) {
  return (name || "indirilen-dosya")
    .replace(/[\\/:*?"<>|\r\n]/g, "_")
    .slice(0, 150);
}

async function validateTarget(value) {
  const url = new URL(value);

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Yalnızca HTTP ve HTTPS bağlantıları desteklenir.");
  }

  if (url.username || url.password) {
    throw new Error("Kimlik bilgisi içeren bağlantılar kabul edilmiyor.");
  }

  const hostname = url.hostname.toLowerCase();

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    throw new Error("Yerel ağ adreslerine erişim engellendi.");
  }

  const { lookup } = await import("node:dns/promises");
  const records = await lookup(hostname, {
    all: true,
    verbatim: true
  });

  if (
    !records.length ||
    records.some(record =>
      record.family === 4
        ? !isPublicIPv4(record.address)
        : !isPublicIPv6(record.address)
    )
  ) {
    throw new Error("Bu sunucu adresine erişime izin verilmiyor.");
  }

  return url;
}

export default async function handler(request) {
  if (request.method !== "GET") {
    return jsonError("Geçersiz istek yöntemi.", 405);
  }

  const requestUrl = new URL(request.url);
  const input = requestUrl.searchParams.get("url");

  if (!input) {
    return jsonError("İndirilecek bağlantı bulunamadı.");
  }

  try {
    let target = await validateTarget(input);
    let upstream = null;

    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      upstream = await fetch(target, {
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
        headers: {
          "User-Agent": "EYEMDownload/1.0"
        }
      });

      if ([301,302,303,307,308].includes(upstream.status)) {
        const location = upstream.headers.get("location");

        if (!location || i === MAX_REDIRECTS) {
          throw new Error("Bağlantı çok fazla yönlendirildi.");
        }

        target = await validateTarget(
          new URL(location, target).href
        );

        continue;
      }

      break;
    }

    if (!upstream || !upstream.ok) {
      throw new Error(
        `Kaynak sunucu dosyayı vermedi (HTTP ${upstream?.status ?? "bilinmiyor"}).`
      );
    }

    const length = Number(
      upstream.headers.get("content-length") || 0
    );

    if (length > MAX_SIZE) {
      return jsonError(
        "Dosya 4 MB sınırını aşıyor. Büyük dosyalar için doğrudan açmayı deneyin.",
        413
      );
    }

    const bytes = await upstream.arrayBuffer();

    if (bytes.byteLength > MAX_SIZE) {
      return jsonError(
        "Dosya 4 MB sınırını aşıyor. Büyük dosyalar için doğrudan açmayı deneyin.",
        413
      );
    }

    const disposition =
      upstream.headers.get("content-disposition") || "";

    const match = disposition.match(
      /filename\*?=(?:UTF-8''|")?([^";]+)/i
    );

    let filename = match
      ? match[1]
      : decodeURIComponent(
          target.pathname.split("/").pop() || "indirilen-dosya"
        );

    try {
      filename = decodeURIComponent(filename);
    } catch {}

    filename = safeFilename(filename);

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") ||
          "application/octet-stream",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition":
          `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });

  } catch (error) {
    return jsonError(
      error?.message || "Dosya indirilemedi.",
      502
    );
  }
}
