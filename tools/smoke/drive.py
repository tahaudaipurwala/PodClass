import json, time, urllib.request, urllib.error, sys, os
B="http://127.0.0.1:8101"
RES=[]
cookie=[None]
def call(method, path, body=None, raw=None, ctype=None, timeout=90):
    data = raw if raw is not None else (None if body is None else json.dumps(body).encode())
    h={}
    if data is not None: h["Content-Type"]=ctype or "application/json"
    if cookie[0]: h["Cookie"]=cookie[0]
    req=urllib.request.Request(B+path,data=data,method=method,headers=h)
    try:
        r=urllib.request.urlopen(req,timeout=timeout); code=r.status; txt=r.read(); hd=r.headers
    except urllib.error.HTTPError as e: code=e.code; txt=e.read(); hd=e.headers
    sc=hd.get("Set-Cookie")
    if sc: cookie[0]=sc.split(";")[0]
    try: j=json.loads(txt) if txt else None
    except Exception: j=None
    return code,j,txt
def check(name, ok, detail=""):
    RES.append((name,bool(ok),detail)); print(("PASS " if ok else "FAIL ")+name+(" :: "+str(detail)[:300] if (detail and not ok) or detail and os.environ.get("V") else ""))
def wait(path, field="status", bad=("generating","writing","pending","running","planning"), tmo=240):
    t=time.time()
    while time.time()-t<tmo:
        c,j,_=call("GET",path)
        if j is None or j.get(field) not in bad: return c,j
        time.sleep(0.7)
    return c,j
def run():
    c,j,_=call("GET","/api/v1/health"); check("health",c==200 and j["status"]=="ok")
    c,j,_=call("GET","/api/v1/status"); check("status",c==200,j); S=j
    print("   status:",json.dumps(S)[:400])
    c,j,_=call("GET","/api/v1/languages"); langs=j["languages"]; check("languages 44",len(langs)==44,len(langs))
    c,j,_=call("GET","/api/v1/voices"); voices=j["voices"]; check("voices list",c==200 and len(voices)>10,len(voices))
    avail=[v for v in voices if v.get("available")]; check("some voices available",len(avail)>=30,len(avail))
    # voice previews for one voice of a few engines
    for vid in ["en-maya","de-sam","hi-ravi","es-lucia","ru-sam"]:
        if not any(v["id"]==vid for v in voices): check("preview "+vid,False,"voice missing"); continue
        c,j,t=call("GET","/api/v1/voices/%s/preview"%vid)
        ok=c==200
        if ok and j and "audio_url" in j:
            c2,_,w=call("GET",j["audio_url"]); ok=c2==200 and w[:4]==b"RIFF" and len(w)>20000
        check("preview "+vid,ok,t[:200])
    # --- lesson EN
    c,j,_=call("POST","/api/v1/lessons",{"notes":"Explain Ohm's law in simple words.","level":"school","language":"en"}); check("lesson create",c in(200,201,202),j)
    lid=j["id"]; c,j=wait("/api/v1/lessons/"+lid)
    check("lesson completes",j["status"]=="completed",j.get("error_message")); check("lesson segments with audio",len(j["segments"])==6 and all(s.get("audio_url") for s in j["segments"]),[s.get("audio_url") for s in j["segments"]][:2])
    seg=j["segments"][0]; c,_,w=call("GET",seg["audio_url"]); check("segment audio wav",c==200 and w[:4]==b"RIFF" and len(w)>10000,len(w))
    check("grounding present",all("grounding" in s for s in j["segments"]),j["segments"][0].keys())
    # --- lesson DE (local pack) and JA (cloud off -> text only)
    c,j,_=call("POST","/api/v1/lessons",{"notes":"Erkläre das Ohmsche Gesetz.","level":"school","language":"de","voice":"de-sam"}); did=j["id"]; c,j=wait("/api/v1/lessons/"+did)
    check("lesson de + voice",j["status"]=="completed" and all(s.get("audio_url") for s in j["segments"]),j.get("error_message"))
    c,j,_=call("POST","/api/v1/lessons",{"notes":"Explain Ohm's law.","level":"school","language":"ja"}); jid=j["id"]; c,j=wait("/api/v1/lessons/"+jid)
    check("lesson ja text-only when no voice",j["status"]=="completed" and len(j["segments"])==6 and not any(s.get("audio_url") for s in j["segments"]),j.get("error_message"))
    # events SSE
    c,j,t=call("GET","/api/v1/lessons/%s/events"%lid,timeout=10); check("lesson events stream",c==200 and b"lesson" in t,t[:100])
    # bad input
    c,j,_=call("POST","/api/v1/lessons",{"notes":"","level":"school"}); check("empty notes refused",c==400,c)
    c,j,_=call("POST","/api/v1/lessons",{"notes":"x"*60000,"level":"school"}); check("huge notes refused",c in(400,413),c)
    c,j,_=call("POST","/api/v1/lessons",{"notes":"hi there notes","level":"school","language":"zz"}); check("unknown language refused",c==400,c)
    c,j,_=call("GET","/api/v1/lessons/lsn_nonexistent"); check("unknown lesson 404/400",c in(400,404),c)
    # --- tutor
    T="/api/v1/lessons/%s/tutor"%lid
    c,j,_=call("GET",T); check("tutor state",c==200 and j["state"],j)
    c,j,_=call("POST",T+"/segment-finished",{"index":0}); check("tutor finished",c==200,j)
    c,j,_=call("POST",T+"/interrupt",{"segment_index":1,"offset_ms":500}); check("tutor interrupt",c==200,j)
    c,j,_=call("POST",T+"/questions",{"question":"Why multiply?"}); check("tutor ask",c in(200,202),j)
    t0=time.time()
    while time.time()-t0<60:
        c,j,_=call("GET",T)
        if j["answers"] and j["answers"][0]["status"]!="pending": break
        time.sleep(0.5)
    a=j["answers"][0]; check("tutor answer ready with audio",a["status"]=="ready" and a.get("audio_url"),a)
    c,j,_=call("POST",T+"/resume"); check("tutor resume",c==200,j)
    # --- review
    c,j,_=call("POST","/api/v1/lessons/%s/review-cards"%lid); check("review cards created",c in(200,201) and j.get("added",0)>0,j)
    c,j,_=call("GET","/api/v1/review/due?limit=10"); check("review due",c==200 and len(j["cards"])>0,j); cards=j["cards"]
    c,j,_=call("POST","/api/v1/review/cards/%s/grade"%cards[0]["id"],{"grade":"good"}); check("review grade",c==200,j)
    c,j,_=call("GET","/api/v1/review/summary"); check("review summary",c==200,j)
    c,j,_=call("POST","/api/v1/review/episode"); check("review episode starts",c in(200,201,202),j)
    if c in(200,201,202) and j:
        eid=j.get("lesson_id") or j.get("id")
        if eid:
            c,j=wait("/api/v1/lessons/"+eid); check("review episode completes",j and j["status"]=="completed",j and j.get("error_message"))
    # --- podcast
    c,j,_=call("POST","/api/v1/podcasts",{"notes":"Explain Ohm's law in simple words please.","language":"en","hosts":2,"minutes":3}); check("podcast create",c in(200,201,202),j); pid=j["id"]
    c,j=wait("/api/v1/podcasts/"+pid,bad=("writing","generating","pending","planning"))
    check("podcast script ready",j["status"] in("script_ready","completed","ready"),(j["status"],j.get("error_message"),j.get("error")))
    print("   podcast status",j["status"])
    if j["status"]=="script_ready" or True:
        c,jj,_=call("POST","/api/v1/podcasts/%s/render"%pid); check("podcast render start",c in(200,201,202),jj)
        c,j=wait("/api/v1/podcasts/"+pid,bad=("rendering","script_ready","writing","generating","pending"),tmo=300)
        check("podcast rendered",j["status"] in("completed","ready"),(j["status"],j.get("error_message")))
        au=j.get("audio_url") or (j.get("segments") or [{}])[0].get("audio_url")
        print("   podcast keys",list(j.keys())[:14])
    c,j,_=call("GET","/api/v1/podcasts?limit=5&offset=0"); check("podcast list",c==200,j)
    # podcast 3 hosts de
    c,j,_=call("POST","/api/v1/podcasts",{"notes":"Erkläre das Ohmsche Gesetz in einfachen Worten.","language":"de","hosts":3,"minutes":3}); p3=j["id"]
    c,j=wait("/api/v1/podcasts/"+p3,bad=("writing","generating","pending","planning")); check("podcast de 3 hosts script",j["status"] in("script_ready","completed","ready"),(j["status"],j.get("error_message")))
    # hinglish refused for podcast
    c,j,_=call("POST","/api/v1/podcasts",{"notes":"Explain Ohm's law in simple words please.","language":"hinglish","hosts":2,"minutes":3}); 
    if c in(200,201,202): c,j=wait("/api/v1/podcasts/"+j["id"],bad=("writing","generating","pending","planning")); check("podcast hinglish refused/failed cleanly",j["status"]=="failed",j["status"])
    else: check("podcast hinglish refused",c==400,c)
    # --- session
    c,j,_=call("POST","/api/v1/sessions",{"notes":"Explain Ohm's law and circuits in detail.","language":"en","minutes":10}); check("session create",c in(200,201,202),j); sid=j["id"]
    c,j=wait("/api/v1/sessions/"+sid,bad=("planning","generating","pending","writing","running"),tmo=300); print("   session",j["status"],[p.get("status") for p in j.get("parts",[])])
    check("session completes",j["status"] in("completed","ready"),(j["status"],j.get("error_message")))
    c,_,_=call("PUT","/api/v1/sessions/%s/position"%sid,{"part":1}); check("session position",c in(200,204),c)
    # --- library / progress / bookmarks
    c,j,_=call("GET","/api/v1/library?limit=50"); check("library lists items",c==200 and len(j["items"])>=4,j and len(j.get("items",[])))
    c,j,_=call("GET","/api/v1/library?q=ohm"); check("library search",c==200,j)
    c,_,_=call("PUT","/api/v1/progress/lesson/%s"%lid,{"part":0,"segment":2,"offset_ms":300}); check("progress save",c in(200,204),c)
    c,j,_=call("GET","/api/v1/progress/lesson/%s"%lid); check("progress read back",c==200 and j["progress"]["segment"]==2,j)
    c,j,_=call("POST","/api/v1/bookmarks",{"kind":"lesson","id":lid,"part":0,"segment":1,"offset_ms":0,"note":"key"}); check("bookmark create",c in(200,201),j); bid=j and j.get("id")
    c,j,_=call("GET","/api/v1/bookmarks?kind=lesson&id=%s"%lid); check("bookmark list",c==200 and len(j.get("bookmarks",[]))>=1,j)
    if bid: c,_,_=call("DELETE","/api/v1/bookmarks/%s"%bid); check("bookmark delete",c in(200,204),c)
    # --- agent
    c,j,_=call("POST","/api/v1/agent/conversations"); check("agent conv",c in(200,201),j); aid=j["id"]
    c,j,_=call("POST","/api/v1/agent/conversations/%s/messages"%aid,{"text":"What is the status of my server?"}); 
    kinds=[e["kind"] for e in j["events"]]; check("agent uses a tool then answers",c==200 and "tool_call" in kinds and kinds[-1]=="assistant",kinds)
    c,j,_=call("POST","/api/v1/agent/conversations/%s/messages"%aid,{"text":"Please make a lesson about Ohm's law"}); kinds=[e["kind"] for e in j["events"]]
    check("agent asks approval for costly tool",j.get("pending") is not None or "approval_request" in kinds,kinds)
    c,j,_=call("POST","/api/v1/agent/conversations/%s/decision"%aid,{"approve":True}); check("agent approve runs tool",c==200 and any(e["kind"]=="tool_result" for e in j["events"]),[e["kind"] for e in j["events"]][-4:])
    c,j,_=call("GET","/api/v1/agent/tools"); check("agent tools list",c==200 and len(j.get("tools",j if isinstance(j,list) else []))>=5,j)
    # --- settings
    c,j,_=call("POST","/api/v1/status/test-llm"); check("settings test-llm",c==200 and j.get("ok") is True,j)
    # --- stt
    c,j,_=call("GET","/api/v1/stt"); check("stt info",c==200 and j.get("available"),j)
    wav=open(os.path.join(os.path.dirname(__file__),"hello.wav"),"rb").read() if os.path.exists(os.path.join(os.path.dirname(__file__),"hello.wav")) else None
    if wav:
        c,j,t=call("POST","/api/v1/stt?language=en",raw=wav,ctype="audio/wav",timeout=120); check("stt transcribes",c==200 and len((j or {}).get("text",""))>3,t[:200]); print("   stt:",j and j.get("text"))
    # --- ocr
    c,j,t=call("POST","/api/v1/images",raw=b"notanimage",ctype="image/png"); check("bad image refused",c in(400,415),c)
    # --- delete lesson
    c,_,_=call("DELETE","/api/v1/lessons/%s"%did); check("lesson delete",c in(200,204),c)
    c,j,_=call("GET","/api/v1/lessons/%s"%did); check("deleted lesson gone",c==404,c)
run()
bad=[r for r in RES if not r[1]]
print("\n%d checks, %d failed"%(len(RES),len(bad)))
for n,_,d in bad: print("  FAIL:",n,str(d)[:400])
