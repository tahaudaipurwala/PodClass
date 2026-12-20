import json,time,urllib.request,sys
B="http://127.0.0.1:8101"
def call(m,p,b=None):
    r=urllib.request.Request(B+p,data=json.dumps(b).encode() if b is not None else None,method=m,headers={"Content-Type":"application/json"})
    try:
        o=urllib.request.urlopen(r,timeout=30); return o.status,json.loads(o.read() or b"{}")
    except urllib.error.HTTPError as e: return e.code,json.loads(e.read() or b"{}")
t0=time.time()
c,l=call("POST","/api/v1/lessons",{"notes":"Explain Ohm's law in simple words please.","level":"school","language":sys.argv[1] if len(sys.argv)>1 else "de"})
lid=l["id"]
while True:
    c,g=call("GET","/api/v1/lessons/"+lid)
    if g["status"]!="generating": break
    time.sleep(1)
print("lesson",g["status"],"%.1fs"%(time.time()-t0),"parts",len(g["segments"]),"audio",sum(1 for s in g["segments"] if s.get("audio_url")),"note",g.get("audio_note"))
t0=time.time()
c,p=call("POST","/api/v1/podcasts",{"notes":"Ohm's law: V = I R. Voltage, current, resistance. Resistors limit current. Power equals V times I.","language":"en","hosts":3,"minutes":5})
pid=p["id"]
while True:
    c,g=call("GET","/api/v1/podcasts/"+pid)
    if g["status"]!="generating": break
    time.sleep(1)
print("script",g["status"],"%.1fs"%(time.time()-t0),len(g.get("turns",[])),"turns")
t0=time.time()
c,r=call("POST","/api/v1/podcasts/%s/render"%pid)
while True:
    c,g=call("GET","/api/v1/podcasts/"+pid)
    if g["audio"]["status"]!="rendering": break
    time.sleep(1)
print("render",g["audio"]["status"],"%.1fs"%(time.time()-t0),g["audio"].get("error"))
