
import { lookup } from "node:dns/promises";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 20000;

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};

function response(statusCode, body, extra = {}) {
  return {
    statusCode,
    headers: { ...headers, ...extra },
    body: JSON.stringify(body)
  };
}

function isPrivateIPv4(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a,b] = p;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isPrivateIPv6(ip) {
  const value = ip.toLowerCase().split("%")[0];

  if (
    value === "::" ||
    value === "::1" ||
    value.startsWith("fc") ||
    value.startsWith("fd") ||
    /^fe[89ab]/.test(value) ||
    value.startsWith("ff")
  ) return true;

  if (value.startsWith("::ffff:")) {
    const mapped = value.slice(7);
    if (mapped.includes(".")) return isPrivateIPv4(mapped);
  }

  return false;
}

async function validateHost(url) {
  const host = url.hostname.toLowerCase();

  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Yerel adreslere erişim engellendi.");
  }

  if (host.startsWith("[") && host.endsWith("]")) {
    throw new Error("IP adresleri doğrudan kabul edilmiyor.");
  }

  const records = await lookup(host, { all: true, verbatim: true });

  if (!records.length) throw new Error("Sunucu adresi bulunamadı.");

  for (const record of records) {
    const privateAddress = record.family === 4
      ? isPrivateIPv4(record.address)
      : isPrivateIPv6(record.address);

    if (privateAddress) {
      throw new Error("Özel veya yerel ağ adreslerine erişim engellendi.");
    }
  }
}

function safeFilename(value) {
  return (value || "eyemdownload-file")
    .replace(/[\r\n"\\\/:*?<>|]/g, "_")
    .replace(/[^\x20-\x7E]/g, "_")
    .slice(0, 150) || "eyemdownload-file";
}

function filenameFromResponse(disposition, url) {
  if (disposition) {
    const utf = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (utf) {
      try { return safeFilename(decodeURIComponent(utf[1])); } catch {}
    }

    const normal = disposition.match(/filename="?([^";]+)"?/i);
    if (normal) return safeFilename(normal[1]);
  }

  const last = url.pathname.split("/").filter(Boolean).pop();
  if (last) {
    try { return safeFilename(decodeURIComponent(last)); } catch {}
  }

  return "eyemdownload-file";
}

export default async (request) => {
  if (request.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (request.httpMethod !== "GET") {
    return response(405, { error: "Yalnızca GET isteği desteklenir." });
  }

  const raw = request.queryStringParameters?.url;

  if (!raw || raw.length > 4096) {
    return response(400, { error: "Geçerli bir dosya bağlantısı gir." });
  }

  let target;

  try {
    target = new URL(raw);
  } catch {
    return response(400, { error: "Bağlantı biçimi geçersiz." });
  }

  if (!["http:", "https:"].includes(target.protocol)) {
    return response(400, { error: "Yalnızca HTTP ve HTTPS bağlantıları desteklenir." });
  }

  if (target.username || target.password) {
    return response(400, { error: "Kimlik bilgisi içeren bağlantılar kabul edilmez." });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    let upstream;
    let current = target;

    for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt++) {
      await validateHost(current);

      upstream = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "EYEMDownload/1.0",
          "Accept": "*/*"
        }
      });

      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const location = upstream.headers.get("location");
        if (!location) throw new Error("Yönlendirme adresi eksik.");
        if (attempt === MAX_REDIRECTS) throw new Error("Çok fazla yönlendirme.");

        current = new URL(location, current);

        if (!["http:", "https:"].includes(current.protocol)) {
          throw new Error("Güvensiz yönlendirme engellendi.");
        }

        if (current.username || current.password) {
          throw new Error("Kimlik bilgili yönlendirme engellendi.");
        }

        continue;
      }

      break;
    }

    if (!upstream || !upstream.ok) {
      return response(502, {
        error: `Kaynak sunucu dosyayı vermedi. HTTP ${upstream?.status ?? "hatası"}.`
      });
    }

    const declaredLength = Number(upstream.headers.get("content-length") || 0);

    if (declaredLength > MAX_BYTES) {
      return response(413, {
        error: "Dosya 4 MB sınırını aşıyor. Büyük dosyalar için doğrudan bağlantıyı kullan."
      });
    }

    if (!upstream.body) {
      return response(502, { error: "Kaynak sunucu dosya içeriği göndermedi." });
    }

    const reader = upstream.body.getReader();
    const chunks = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      total += value.byteLength;

      if (total > MAX_BYTES) {
        await reader.cancel();
        return response(413, {
          error: "Dosya 4 MB sınırını aşıyor. Büyük dosyalar için doğrudan bağlantıyı kullan."
        });
      }

      chunks.push(Buffer.from(value));
    }

    const file = Buffer.concat(chunks);
    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    const filename = filenameFromResponse(
      upstream.headers.get("content-disposition"),
      current
    );

    return {
      statusCode: 200,
      headers: {
        ...headers,
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(file.length),
        "X-Content-Type-Options": "nosniff"
      },
      isBase64Encoded: true,
      body: file.toString("base64")
    };
  } catch (error) {
    const message = error.name === "AbortError"
      ? "İstek zaman aşımına uğradı."
      : error.message || "İndirme sırasında hata oluştu.";

    return response(502, { error: message });
  } finally {
    clearTimeout(timer);
  }
};
