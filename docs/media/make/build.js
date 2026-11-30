'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('@playwright/test');
const { capture } = require('./capture-output');

const OUT = path.join(__dirname, '..', 'affected-run.gif');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const W = 960;
const H = 540;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Builds a terminal-style page that types each captured command and prints its real output line by line. */
function terminalHtml(steps) {
  const data = JSON.stringify(steps.map((s) => ({ cmd: esc(s.cmd), out: esc(s.out.replace(/\n{2,}/g, '\n')).split('\n') })));
  return `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#0b1020;font:14px/21px "DejaVu Sans Mono",Menlo,Consolas,monospace;color:#d6deeb;height:100vh;overflow:hidden}
.bar{height:34px;background:#161b2e;display:flex;align-items:center;padding:0 14px;gap:8px;color:#7f8aa8;font:13px system-ui,sans-serif}
.d{width:12px;height:12px;border-radius:50%}#t{padding:14px 22px;white-space:pre-wrap;word-break:break-word}
.p{color:#7ee787}.c{color:#fff}.o{color:#9fb0d0}.ok{color:#7ee787}.warn{color:#ffb86b;font-weight:700}.sel{color:#82aaff}.dim{color:#5c6a8a}
.cur{display:inline-block;width:8px;height:16px;background:#d6deeb;vertical-align:-3px}</style>
<div class="bar"><span class="d" style="background:#ff5f56"></span><span class="d" style="background:#ffbd2e"></span><span class="d" style="background:#27c93f"></span>&nbsp;demo app: Acme HR &middot; branch feature/benefit-plans</div>
<div id="t"></div><script>
const steps=${data};const t=document.getElementById('t');
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const color=(l)=>/passed/.test(l)?'<span class="ok">'+l+'</span>':/^perf (regression|budget)/.test(l)?'<span class="warn">'+l+'</span>':/←|^\\[\\d+\\/\\d+\\]/.test(l)?'<span class="sel">'+l+'</span>':/^(report|results):/.test(l)?'<span class="dim">'+l+'</span>':l;
(async()=>{await wait(500);
for(const s of steps){
  const line=document.createElement('div');t.appendChild(line);
  let typed='';for(const ch of s.cmd){typed+=ch;line.innerHTML='<span class="p">$ </span><span class="c">'+typed+'</span><span class="cur"></span>';await wait(30);}
  line.innerHTML='<span class="p">$ </span><span class="c">'+typed+'</span>';await wait(400);
  for(const l of s.out){const d=document.createElement('div');d.className='o';d.innerHTML=color(l)||'&nbsp;';t.appendChild(d);await wait(170);}
  await wait(1100);t.appendChild(document.createElement('br'));
}
const e=document.createElement('div');e.innerHTML='<span class="p">$ </span><span class="cur"></span>';t.appendChild(e);
})();</script>`;
}

/** Captures real output, replays it in a recorded browser page and converts the video to a palette-optimized GIF. */
async function main() {
  const steps = await capture();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'anye2e-media-'));
  try {
    const html = path.join(tmp, 'terminal.html');
    fs.writeFileSync(html, terminalHtml(steps));
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: tmp, size: { width: W, height: H } } });
    const page = await ctx.newPage();
    await page.goto(`file://${html}`);
    await page.waitForTimeout(Number(process.env.DEMO_MS) || 14000);
    const video = page.video();
    await ctx.close();
    await browser.close();
    const webm = path.join(tmp, 'terminal.webm');
    fs.renameSync(await video.path(), webm);
    const pal = path.join(tmp, 'pal.png');
    const vf = `fps=10,scale=${W}:-1:flags=lanczos`;
    execFileSync(FFMPEG, ['-y', '-i', webm, '-vf', `${vf},palettegen=max_colors=64`, pal], { stdio: 'ignore' });
    execFileSync(FFMPEG, ['-y', '-i', webm, '-i', pal, '-lavfi', `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5`, '-loop', '0', OUT], { stdio: 'ignore' });
    console.log(OUT, `${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
