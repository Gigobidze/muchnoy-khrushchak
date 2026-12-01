"""Local UI verification only. The Android app uses its native network bridge."""
import json
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit,parse_qs

root=Path(__file__).parent.parent
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(root/'assets'),**kwargs)
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()
    def log_message(self,*args):pass
    def do_GET(self):
        parsed=urlsplit(self.path)
        if parsed.path=='/_mobile_proxy':
            url=parse_qs(parsed.query).get('url',[''])[0]
            if url=='https://mobile.example.invalid/fixture':
                result={'body':'<title>Mobile Bioinformatics Fixture</title><script type="application/ld+json">{"@type":"Event","name":"Mobile Bioinformatics Fixture","startDate":"2027-03-01","eventAttendanceMode":"https://schema.org/OnlineEventAttendanceMode","description":"UI verification only","offers":{"price":0,"priceCurrency":"EUR"}}</script>','contentType':'text/html'}
                status=200
            else:result={'error':'Тестовый источник недоступен. Ссылка сохранена.'};status=400
            raw=json.dumps(result).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw);return
        super().do_GET()
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
url='http://127.0.0.1:'+str(server.server_port)+'/'
(root/'tests/preview.url').write_text(url,encoding='utf-8')
print(url,flush=True)
server.serve_forever()
