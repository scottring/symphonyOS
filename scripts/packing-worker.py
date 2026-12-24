"""Outbound only. Never expose the Hermes gateway or accept arbitrary tools."""
import json, os, subprocess, sys, time, urllib.request
from pathlib import Path

RUNNER = '\nimport sys\nimport run_agent\nfrom hermes_cli.oneshot import run_oneshot\n# One-shot mode ignores --ignore-rules, so personal memory and rules are turned\n# off here: a family answer must not draw on them. No session is kept either.\nclass FamilyAgent(run_agent.AIAgent):\n    def __init__(self, **kw):\n        super().__init__(**{**kw, "skip_context_files": True, "skip_memory": True, "session_db": None})\nrun_agent.AIAgent = FamilyAgent\nsys.exit(run_oneshot(sys.stdin.read(), provider="openai-codex", model="gpt-6.3-astra", toolsets="clarify"))\n'
token = (Path.home()/'.hermes/symphony-packing.key').read_text().strip()

def exchange(body):
    req = urllib.request.Request(os.environ['PACKING_URL'], json.dumps(body).encode(),
        {'Content-Type':'application/json','x-packing-worker': token})
    with urllib.request.urlopen(req,timeout=35) as response:
        return json.load(response)

def answer(prompt):
    try:
        p = subprocess.run([sys.executable,'-I','-c',RUNNER],input=prompt,text=True,
            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,cwd='/tmp',timeout=32,check=True)
        result = json.loads(p.stdout[p.stdout.index('{'):p.stdout.rindex('}')+1])
        if isinstance(result.get('reply'),str) and result['reply'].strip():
            return dict(reply=result['reply'][:650],changes=(result.get('changes') or [])[:20])
    except Exception:
        pass
    return {'failed':True}

while True:
    try:
        job = exchange({'op':'take'})
        if job:
            exchange({'op':'answer','id':job['id'],'result':answer(job['payload'])})
    except Exception:
        time.sleep(8)
