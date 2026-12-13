import json,time,urllib.request
B="http://127.0.0.1:8080/api/v1"
def call(m,p,b=None):
    r=urllib.request.Request(B+p,method=m,data=json.dumps(b).encode() if b is not None else None,headers={"content-type":"application/json"})
    try:
        with urllib.request.urlopen(r) as f: return json.load(f)
    except urllib.error.HTTPError as e: return {"http":e.code,**json.load(e)}
def dur(lid):
    l=call("GET","/lessons/"+lid); return sum(s.get("duration_ms") or 0 for s in l["segments"])/1000
t0=time.time()
sid=call("POST","/sessions",{"notes":"Batteries store chemical energy and release it as current. "*5,"minutes":20})["id"]
ready={}
def poll(until):
    while time.time()-t0<900:
        s=call("GET","/sessions/"+sid)
        for p in s["parts"]:
            if p["status"]=="ready" and p["index"] not in ready: ready[p["index"]]=time.time()-t0; print("part",p["index"],"ready at %.1fs"%ready[p["index"]],flush=True)
        if until(s): return s
        time.sleep(0.5)
s=poll(lambda s:len(ready)>=2 and sum(p["status"]=="ready" for p in s["parts"])>=2)
print("status",s["status"],"parts",[p["status"] for p in s["parts"]],"planned",s["planned_minutes"])
time.sleep(3); s=call("GET","/sessions/"+sid); print("after 3s idle:",[p["status"] for p in s["parts"]])
for k in (1,2):
    t=time.time(); call("PUT","/sessions/%s/position"%sid,{"part":k}); poll(lambda s,k=k:s["parts"][k+1]["status"]=="ready"); print("listener at part %d -> part %d took %.1fs"%(k,k+1,time.time()-t))
s=poll(lambda s:s["status"] in("completed","failed"))
print("final",s["status"])
for p in s["parts"]: print(p["index"],p["title"],"audio %.1fs"%dur(p["lesson_id"]))
