"""Run from the project root after npm run build. Isolates the repo's own marker JSX in Chromium."""
from pathlib import Path
import os,sys,subprocess
bad=False
from playwright.sync_api import sync_playwright
src=Path("src/games/starlight-guard/StarlightGuardGame.tsx").read_text()
markup=src[src.index('{hud.markers.map('):].split('          })}')[0]+'})}'
test=Path('tests/starlight-architecture.test.ts').read_text()
fixture=test.split('const longStacked: ProjectedMarker[] = ')[1].split('];')[0]+']'
source=("""
import React from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {estimateMarkerRect,resolveMarkerOverlaps} from './src/games/starlight-guard/engine/StarlightHudProjector.ts'
const markers="""+fixture+"""
const root=createRoot(document.getElementById('lab'))
window.test=(edge)=>{
 const a=markers[0], b=markers[1]
 const input=edge?[{...a,label:'预警 · 富矿陨星坠落',subLabel:'210m · 24s',x:.94,y:.5},{...b,label:'蓝方运输艇 (120)',subLabel:'220m',x:.94-158/innerWidth,y:.5}]:markers
 const hud={playerTeam:'blue',markers:resolveMarkerOverlaps(input,'blue',innerWidth,innerHeight)}
 flushSync(()=>root.render(<div>"""+markup+"""</div>))
 return [...document.querySelector('#lab>div').children].map((e,i)=>{
 const r=e.getBoundingClientRect(),m=hud.markers[i],size=estimateMarkerRect(m,!!m.compact,innerWidth,innerHeight)
 return [m.id, Math.round(size.widthPx),Math.round(r.width),Math.round(r.left),Math.round(r.right),Math.round(r.top),Math.round(r.bottom),m.nearCenter,getComputedStyle(e).opacity]})
}
""")
script=subprocess.run(['node_modules/.bin/esbuild','--loader=tsx','--bundle'],input=source,check=True,capture_output=True,text=True).stdout
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
 p=b.new_page();p.set_content('<div id="lab"></div>');p.add_style_tag(path=str(next(Path('dist/assets').glob('index-*.css'))));p.add_script_tag(content=script)
 for w,h in [(1366,768),(844,390),(390,844)]:
  p.set_viewport_size({'width':w,'height':h})
  for edge in (False,True):
   p.evaluate('x=>test(x)',edge)
   p.wait_for_timeout(350)
   rows=p.evaluate('x=>test(x)',edge)
   errors=[]
   if not rows: raise RuntimeError('No rendered labels')
   for i,a in enumerate(rows):
    if a[3]<0 or a[4]>w or a[5]<0 or a[6]>h: errors.append([a[0],'outside'])
    for b2 in rows[:i]:
     if min(a[4],b2[4])>max(a[3],b2[3]) and min(a[6],b2[6])>max(a[5],b2[5]):
      errors.append([a[0],b2[0],'overlap'])
   print(w,edge,rows,errors)
   bad |= bool(errors)
 b.close()

if bad and '--check' in sys.argv: sys.exit(1)
