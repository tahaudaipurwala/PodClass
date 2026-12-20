import json, http.server, base64, struct, math, sys, re, os, time, threading
DELAY=float(os.environ.get('FAKE_TTS_DELAY','0')); EVERY=int(os.environ.get('FAKE_TTS_429_EVERY','0')); CNT=[0]; LOCK=threading.Lock()
def wav(sec=1.0, f=330):
    n=int(24000*sec); pcm=b''.join(struct.pack('<h',int(8000*math.sin(2*math.pi*f*i/24000))) for i in range(n))
    return b'RIFF'+struct.pack('<I',36+len(pcm))+b'WAVEfmt '+struct.pack('<IHHIIHH',16,1,1,24000,48000,2,16)+b'data'+struct.pack('<I',len(pcm))+pcm
VOICES={}
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))))
        key=self.headers.get('x-goog-api-key'); 
        if key!='AQ.fakekeyfakekeyfakekeyfakekeyfakekeyfakekey1': return self.out(401,{"error":{"code":401,"message":"bad key","status":"UNAUTHENTICATED"}})
        if self.path.endswith('/interactions'):
            with LOCK: CNT[0]+=1; n=CNT[0]
            if EVERY and n%EVERY==0: return self.out(429,{"error":{"code":429,"message":"Resource exhausted","status":"RESOURCE_EXHAUSTED"}})
            time.sleep(DELAY)
            v=req['generation_config']['speech_config'][0]['voice']; VOICES[v]=VOICES.get(v,0)+1
            open(sys.argv[1],'a').write("tts "+v+" "+req['input'][0]['content'][0]['text'][:30].replace("\n"," ")+"\n")
            return self.out(200,{"steps":[{"type":"model_output","content":[{"type":"audio","mime_type":"audio/wav","data":base64.b64encode(wav(1.0+len(req['input'][0]['content'][0]['text'])/200)).decode()}]}]})
        if any('inline_data' in p for c in req.get('contents',[]) for p in c.get('parts',[])):
            open(sys.argv[1],'a').write('stt\n'); return self.out(200,{'candidates':[{'content':{'parts':[{'text':' What is Ohm law? '}]}}]})
        # LLM: forward to the other fake
        import urllib.request
        txt=json.dumps(req)
        r=urllib.request.Request('http://127.0.0.1:18990/v1/chat/completions',data=json.dumps({"messages":[{"role":"system","content":"\n".join(p.get("text","") for p in (req.get('systemInstruction') or req.get('system_instruction') or {}).get("parts",[]))},{"role":"user","content":"\n".join(p.get("text","") for c in req.get('contents',[]) for p in c.get("parts",[]))}]}).encode(),headers={'Content-Type':'application/json'})
        o=json.loads(urllib.request.urlopen(r).read())['choices'][0]['message']['content']
        return self.out(200,{"candidates":[{"content":{"parts":[{"text":o}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":5}})
    def do_GET(self):
        if self.headers.get('x-goog-api-key')!='AQ.fakekeyfakekeyfakekeyfakekeyfakekeyfakekey1': return self.out(403,{"error":{"code":403,"message":"API key not valid"}})
        return self.out(200,{"models":[{"name":"models/gemini-3.8-flash"}]})
    def out(self,c,b):
        d=json.dumps(b).encode(); self.send_response(c); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(d))); self.end_headers(); self.wfile.write(d)
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',18991),H).serve_forever()
