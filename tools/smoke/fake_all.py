import json, http.server, re, sys
TXT={
"en":("Ohm's law",["Today we learn Ohm's law. It links voltage, current and resistance in a simple circuit.","Voltage is the push on the electrons. Current is how much charge flows each second.","Resistance slows the current down. A bigger resistance means a smaller current at the same voltage.","If we double the voltage, the current doubles too, as long as the resistance stays the same.","For example, twelve volts across four ohms gives three amperes. We just divide voltage by resistance.","In short, voltage equals current times resistance. With this rule you can understand many circuits."]),
"German":("Das Ohmsche Gesetz",["Heute lernen wir das Ohmsche Gesetz kennen. Es beschreibt, wie Spannung, Strom und Widerstand zusammenhängen.","Die Spannung gibt an, wie stark die Elektronen angetrieben werden. Der Strom ist die Menge der Ladung, die pro Sekunde fließt.","Der Widerstand bremst den Strom. Je größer der Widerstand ist, desto kleiner ist der Strom bei gleicher Spannung.","Wenn wir die Spannung verdoppeln, verdoppelt sich auch der Strom. Das gilt, solange der Widerstand gleich bleibt.","Ein Beispiel: Bei zwölf Volt und vier Ohm fließen drei Ampere. Wir teilen einfach die Spannung durch den Widerstand.","Zusammengefasst: Spannung ist gleich Strom mal Widerstand. Mit dieser Regel kannst du viele Schaltungen verstehen."]),
"Japanese":("オームの法則",["今日はオームの法則を学びます。電圧と電流と抵抗の関係を説明します。","電圧は電子を押す力です。電流は一秒間に流れる電気の量です。","抵抗は電流を妨げます。抵抗が大きいほど、同じ電圧でも電流は小さくなります。","電圧を二倍にすると、抵抗が同じなら電流も二倍になります。","例えば、十二ボルトで四オームなら、三アンペアが流れます。","まとめると、電圧は電流かける抵抗です。この法則で多くの回路が分かります。"]),
}
CODE={"English":"en","German":"de","Japanese":"ja"}
KINDS=["introduction","definition","intuition","intuition","worked_example","recap"]
def lesson(lang):
    t,sp=TXT.get(lang,TXT["en"])
    return {"title":t,"language":CODE.get(lang,"en"),"level":"undergraduate","segments":[{"kind":k,"display_text":s,"spoken_text":s} for k,s in zip(KINDS,sp)]}
def podcast(text):
    m=re.search(r'Set "language" to "([a-z-]+)"',text); code=m.group(1) if m else "en"
    n=3 if 'speaker "student"' in text else 2
    roles=["presenter","expert","student"][:n]
    import itertools
    lines=["Welcome everyone, today we talk about Ohm's law and why it matters for simple circuits.","Thanks for having me. Ohm's law says that voltage equals current multiplied by resistance in many circuits.","So if the resistance gets bigger, what happens to the current when the voltage stays the same?","The current gets smaller. Think of a narrow pipe that lets less water through each second.","That picture helps. And what if we raise the voltage while keeping the same resistor in place?","Then the current grows in the same proportion. Double the voltage and the current doubles as well.","Can you give us a small example with real numbers that listeners could try at home today?","Sure. Twelve volts across a four ohm resistor gives three amperes, because twelve divided by four is three.","That is easy to remember. Voltage divided by resistance gives the current in the circuit every time.","Exactly, and rearranged it gives resistance as voltage divided by current when you measure both.","So the three quantities always travel together, and knowing two of them gives you the third one.","Well said. Let us wrap up: Ohm's law links voltage, current and resistance, and it is the first tool for circuits."]
    turns=[{"speaker":roles[i%n],"text":lines[i%len(lines)]+(" Point number %d of the talk."%(i+1))} for i in range(13)]
    # keep the last turn by presenter
    return {"title":"Ohm's law talk","language":code,"turns":turns}
SEEN=[]
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))))
        text="\n".join(m.get("content","") if isinstance(m.get("content"),str) else json.dumps(m.get("content")) for m in req.get("messages",[]))
        if "planning a long listening session" in text:
            kind="plan"; c={"title":"Circuits","language":"en","parts":[{"title":"Basics","focus":"Explain basics step by step.","minutes":5},{"title":"Examples","focus":"Explain examples step by step.","minutes":5}]}
        elif "You are the PodClass Agent" in text:
            kind="agent"
            last=text.split("<agent_transcript>")[-1].split("Student: ")[-1]
            if "tool_result" in last or "the action" in last: c={"say":"Done. Your server is ready: the tool result shows what it can do."}
            elif "status" in last.lower(): c={"say":"Let me check the server.","call":{"tool":"get_status","args_json":"{}"}}
            elif "make a lesson" in last.lower(): c={"say":"I can make that lesson.","call":{"tool":"create_lesson","args_json":json.dumps({"notes":"Ohm's law links voltage current and resistance.","language":"en","level":"school"})}}
            else: c={"say":"Hello! I can look at your lessons or make new ones."}
        elif "interrupted a spoken lesson" in text:
            kind="answer"; c={"display_text":"Because current depends on both voltage and resistance.","spoken_text":"Because the current depends on both the voltage and the resistance, so we multiply them."}
        elif "writing a podcast episode" in text:
            kind="podcast"; c=podcast(text)
        else:
            m=re.search(r"in (English|German|Japanese)[ (]",text); lang=m.group(1) if m else "English"
            if "Ohm" not in text and "ohm" not in text and "part" not in text.lower(): pass
            kind="lesson-"+lang; c=lesson(lang)
        SEEN.append(kind); open(sys.argv[1],'a').write(kind+"\n")
        body=json.dumps({"model":"fake","choices":[{"finish_reason":"stop","message":{"role":"assistant","content":json.dumps(c,ensure_ascii=False)}}],"usage":{"prompt_tokens":10,"completion_tokens":20}}).encode()
        self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',18990),H).serve_forever()
