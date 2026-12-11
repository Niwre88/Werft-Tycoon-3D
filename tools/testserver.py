"""Kleiner Test-Server nur für die Entwicklung (das Spiel selbst braucht keinen Server).

Liefert den Projektordner aus und nimmt per POST /foto?name=xyz ein Canvas-Bild
(als data:image/png;base64,...) entgegen und speichert es unter tools/fotos/xyz.png.
Mit &typ=wav wird eine Hörprobe (data:audio/wav;base64,...) als tools/fotos/xyz.wav gespeichert.
Start:  python tools/testserver.py   (lauscht nur auf 127.0.0.1:8123)
"""
import base64
import http.server
import pathlib
import re
import urllib.parse

WURZEL = pathlib.Path(__file__).resolve().parent.parent
FOTOS = WURZEL / "tools" / "fotos"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WURZEL), **kwargs)

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        frage = urllib.parse.parse_qs(url.query)
        name = frage.get("name", ["bild"])[0]
        endung = "wav" if frage.get("typ", [""])[0] == "wav" else "png"
        if url.path != "/foto" or not re.fullmatch(r"[\w-]{1,40}", name):
            self.send_error(400, "Ungueltige Anfrage")
            return
        laenge = int(self.headers.get("Content-Length", 0))
        daten = self.rfile.read(min(laenge, 40_000_000)).decode("ascii", "ignore")
        if "," in daten:
            daten = daten.split(",", 1)[1]
        FOTOS.mkdir(parents=True, exist_ok=True)
        (FOTOS / f"{name}.{endung}").write_bytes(base64.b64decode(daten))
        self.send_response(204)
        self.end_headers()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", 8123), Handler).serve_forever()
