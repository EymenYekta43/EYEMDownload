
import { lookup } from "node:dns/promises";

const MAX_SIZE = 4 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function isPublicIP(ip) {
  if (ip.includes(":")) {
    // Yalnızca genel IPv6 adres alanına izin ver.
    return /^[23][0-9a-f]{0,3}:/i.test(ip);
  }

  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }

  const [a, b, c] = p;

  if (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  ) return false;

  return true;
}

async function validateUrl(value) {
  const url = new URL(value);

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Yalnızca HTTP ve HTTPS bağlantıları desteklenir.");
  }

  if (url.username || url.password) {
    throw new Error("Kimlik bilgisi içeren bağlantılar kabul edilmiyor.");
  }

  const addresses = await lookup(url.hostname, { all: true });

  if (!addresses.length || addresses.some(x => !isPublicIP(x.address))) {
    throw new Error("Bu sunucu adresine erişime izin verilmiyor.");
  }

  return url;
}

function jsonError(message, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}

function cleanFilename(name) {
  return (name || "eyemdownload-dosya")
    .replace(/[\\/:*?"<>|\r\n]/g, "_")
    .slice(0, 150);
}

export default async function handler(request) {
  if (request.method !== "GET") {
    return jsonError("Geçersiz istek yöntemi.", 405);
  }

  const requestUrl = new URL(request.url);
  const inputUrl = requestUrl.searchParams.get("url");

  if (!inputUrl) {
    return jsonError("İndirilecek bağlantı bulunamadı.");
  }

  try {
    let target = await validateUrl(inputUrl);
    let response;

    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      response = await fetch(target, {
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
        headers: {
          "User-Agent": "EYEMDownload/1.0"
        }
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");

        if (!location || i === MAX_REDIRECTS) {
          throw new Error("Bağlantı yönlendirme sınırını aştı.");
        }

        target = await validateUrl(new URL(location, target).href);
        continue;
      }

      break;
    }

    if (!response || !response.ok) {
      throw new Error(
        `Kaynak sunucu dosyayı vermedi. HTTP ${response?.status || "hatası"}`
      );
    }

    const declaredSize = Number(response.headers.get("content-length") || 0);

    if (declaredSize > MAX_SIZE) {
      return jsonError("Dosya 4 MB sınırını aşıyor. Doğrudan açmayı deneyin.", 413);
    }

    const data = await response.arrayBuffer();

    if (data.byteLength > MAX_SIZE) {
      return jsonError("Dosya 4 MB sınırını aşıyor. Doğrudan açmayı deneyin.", 413);
    }

    const disposition = response.headers.get("content-disposition") || "";
    const filenameMatch = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);

    let filename = filenameMatch
      ? decodeURIComponent(filenameMatch[1].replace(/"$/, ""))
      : decodeURIComponent(target.pathname.split("/").pop() || "indirilen-dosya");

    filename = cleanFilename(filename);

    return new Response(data, {
      status: 200,
      headers: {
        "Content-Type": response.headers.get("content-type") || "application/octet-stream",
        "Content-Length": String(data.byteLength),
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store"
      }
    });

  } catch (error) {
    return jsonError(error.message || "Dosya indirilemedi.", 502);
  }
}
