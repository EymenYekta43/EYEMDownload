import json, os, webbrowser, urllib.request, urllib.error
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

KLASOR = os.path.dirname(os.path.abspath(__file__))
API = "https://api.dify.ai/v1/chat-messages"
PORT = 8765
sohbet = {}

def anahtarlar():
    k = {}
    try:
        with open(os.path.join(KLASOR, "anahtarlar.txt"), encoding="utf-8-sig") as f:
            for s in f:
                if "=" in s and not s.startswith("#"):
                    a, b = s.split("=", 1)
                    if b.strip():
                        k[a.strip()] = b.strip()
    except FileNotFoundError:
        pass
    return k

def dify(rol, metin, key):
    veri = {"inputs": {}, "query": metin, "user": "kurucu", "response_mode": "streaming",
            "conversation_id": sohbet.get(rol, "")}
    istek = urllib.request.Request(API, json.dumps(veri).encode(), {
        "Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "sehir-koprusu/1.0"})
    cevap = ""
    with urllib.request.urlopen(istek, timeout=300) as r:
        for satir in r:
            if not satir.startswith(b"data:"):
                continue
            o = json.loads(satir[5:])
            tur = o.get("event")
            if tur == "message":
                cevap += o.get("answer", "")
            elif tur == "message_replace":
                cevap = o.get("answer", "")
            elif tur == "error":
                raise RuntimeError(o.get("message", "Dify hatası"))
            if o.get("conversation_id"):
                sohbet[rol] = o["conversation_id"]
    return cevap or "Asistan boş cevap döndürdü. Akışın Cevap düğümünü kontrol edin."

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def yolla(self, kod, govde, tur="application/json"):
        if not isinstance(govde, bytes):
            govde = json.dumps(govde).encode()
        self.send_response(kod)
        self.send_header("Content-Type", tur + "; charset=utf-8")
        self.send_header("Content-Length", str(len(govde)))
        self.end_headers()
        self.wfile.write(govde)

    def yerel(self):
        return self.headers.get("Host") in (f"127.0.0.1:{PORT}", f"localhost:{PORT}")

    def do_GET(self):
        if not self.yerel():
            return self.yolla(403, {})
        if self.path == "/durum":
            return self.yolla(200, list(anahtarlar()))
        if self.path == "/":
            with open(os.path.join(KLASOR, "sehir.html"), "rb") as f:
                return self.yolla(200, f.read(), "text/html")
        self.yolla(404, {})

    def do_POST(self):
        if not self.yerel() or self.path != "/gorev" or self.headers.get("Content-Type") != "application/json":
            return self.yolla(403, {})
        try:
            v = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            key = anahtarlar().get(v["rol"])
            if not key:
                raise RuntimeError("Bu rol için anahtarlar.txt boş.")
            self.yolla(200, {"cevap": dify(v["rol"], v["metin"], key)})
        except urllib.error.HTTPError as e:
            self.yolla(502, {"hata": f"Dify {e.code}: {e.read().decode(errors='replace')[:400]}"})
        except Exception as e:
            self.yolla(500, {"hata": str(e)})

if __name__ == "__main__":
    adres = f"http://127.0.0.1:{PORT}"
    s = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    print("Şehir açık:", adres, "\nKapatmak için bu pencereyi kapatın.")
    webbrowser.open(adres)
    s.serve_forever()
