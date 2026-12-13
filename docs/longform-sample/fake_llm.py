import json, http.server, re, sys
import os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','podcast-sample'))
from sample_scripts import FACTS
TITLES=["What a battery stores","The two metals","Moving charge","Putting it together"]
PLAN={"title":"How a battery works","language":"en","parts":[{"title":t,"focus":"Explain "+t.lower()+" using the material, step by step.","minutes":5} for t in TITLES]}
def lesson(part):
    segs=[]
    n=10
    for i in range(n):
        spoken=" ".join(FACTS[(part*10+i*6+k)%len(FACTS)] for k in range(6))
        kind="introduction" if i==0 else "recap" if i==n-1 else "intuition"
        segs.append({"kind":kind,"display_text":"Point %d"%(i+1),"spoken_text":spoken})
    return {"title":TITLES[part%4],"language":"en","level":"undergraduate","segments":segs}
LOG=open(sys.argv[1] if len(sys.argv)>1 else '/dev/null','w')
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        raw=self.rfile.read(int(self.headers.get('Content-Length',0))); req=json.loads(raw)
        text="\n".join(m.get("content","") for m in req.get("messages",[]))
        if "planning a long listening session" in text: content=json.dumps(PLAN); kind="plan"
        else:
            m=re.search(r"This is part (\d+) of",text); part=int(m.group(1))-1 if m else 0
            content=json.dumps(lesson(part)); kind="lesson%d"%part
        LOG.write(kind+"\n"); LOG.flush()
        body=json.dumps({"model":"fake-local","choices":[{"finish_reason":"stop","message":{"role":"assistant","content":content}}],"usage":{"prompt_tokens":10,"completion_tokens":20}}).encode()
        self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',18997),H).serve_forever()
