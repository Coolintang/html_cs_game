"""Run after npm run build, from the repository root. Static offline fallback. Python Playwright."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from functools import partial
import http.server, threading, json, os, sys
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(Path('dist').resolve())))
threading.Thread(target=server.serve_forever,daemon=True).start()
bad=False
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    for touch in [False, True]:
        page=browser.new_page(viewport={'width':390,'height':844},has_touch=touch)
        page.set_default_timeout(60000)
        page.goto('http://127.0.0.1:'+str(server.server_port)+'/#/game/starlight-guard')
        page.get_by_text('进入战区',exact=False).first.evaluate('el=>el.click()')
        page.wait_for_selector('.sg-flight')
        for w,h in [(390,844),(844,390),(390,844),(1366,768)]:
            page.set_viewport_size({'width':w,'height':h})
            page.wait_for_timeout(1600)
            page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))')
            data=page.evaluate("""() => {
             const xy=e=>{let r=e?.getBoundingClientRect();return r?[r.x,r.y,r.width,r.height].map(Math.round):null}
             const q=s=>xy(document.querySelector(s))
             const buttons=[...document.querySelectorAll('button')].filter(e=>e.offsetWidth&&e.innerText.length&&e.innerText.length<=8)
             const canvas=document.querySelector('canvas')
             const cover=buttons.map(e=>[e.innerText,xy(e)])
             return {canvas:xy(canvas),parent:xy(canvas.parentElement),hud:q('.sg-flight'),score:q('.sg-score'),left:q('.sg-port'),right:q('.sg-starboard'),actions:q('.sg-actions'),buttons:cover}
            }""")
            ok=data['canvas']==data['parent']==data['hud']==[0,0,w,h]
            bad |= not ok
            print(json.dumps(dict(touch=touch,viewport=[w,h],dimensionsMatch=ok,**data),ensure_ascii=False),flush=True)
        page.close()
    browser.close()
server.shutdown()
if bad and '--check' in sys.argv: sys.exit(1)
