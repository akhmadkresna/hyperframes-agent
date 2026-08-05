/**
 * Render each labeled option page via Chrome headless.
 * Pages are separate HTML files built from templates.
 */
import { writeFileSync, mkdirSync } from "fs";
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const chrome =
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outDir = path.join(__dirname, "_shots");
mkdirSync(outDir, { recursive: true });

const shared = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@500;700;800&family=Fraunces:opsz,wght@9..144,500;700&display=swap');
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { width:1920px; height:1080px; overflow:hidden; font-family:'DM Sans',system-ui,sans-serif; }
  .tag { position:absolute; left:36px; top:28px; z-index:20; font-size:13px; font-weight:800; letter-spacing:0.14em; text-transform:uppercase; }
  .subtag { position:absolute; left:36px; top:52px; z-index:20; font-size:15px; font-weight:700; }
  .demo-chat { height:100%; display:flex; flex-direction:column; padding:28px 32px; }
  .demo-top { font-size:13px; letter-spacing:0.12em; color:#888; font-weight:700; margin-bottom:18px; }
  .demo-msg { max-width:85%; background:#1a1f27; border-radius:18px; padding:16px 18px; font-size:18px; line-height:1.45; color:#e8e8e8; margin-bottom:14px; }
  .demo-msg.user { align-self:flex-end; background:#243044; }
  .demo-composer { margin-top:auto; display:flex; align-items:center; gap:12px; background:#161a22; border-radius:999px; padding:14px 18px; border:1px solid rgba(255,255,255,0.08); }
  .demo-composer span { flex:1; color:#aaa; font-size:17px; }
  .demo-send { width:40px; height:40px; border-radius:50%; background:#F5A623; color:#111; display:grid; place-items:center; font-weight:800; }
`;

const pages = {
  "1a-explainer": {
    title: "Option 1 · Explainer",
    sub: "Contrast — dark blueprint (current family, polished)",
    html: `
    <style>${shared}
      body { background:#05070A; color:#fff; }
      .tag { color:#F5A623; } .subtag { color:rgba(255,255,255,0.55); }
      .grid { position:absolute; inset:0; background-image:
        radial-gradient(ellipse 70% 60% at 36% 45%, rgba(28,48,88,0.55) 0%, transparent 70%),
        radial-gradient(ellipse 45% 50% at 78% 35%, rgba(59,110,255,0.2) 0%, transparent 65%),
        linear-gradient(rgba(90,130,180,0.08) 1px, transparent 1px),
        linear-gradient(90deg, rgba(90,130,180,0.08) 1px, transparent 1px);
        background-size:auto,auto,96px 96px,96px 96px; }
      .bloom { position:absolute; right:-60px; top:-40px; width:900px; height:1100px;
        background: radial-gradient(ellipse 55% 48% at 70% 42%, rgba(59,110,255,0.75) 0%, transparent 68%),
          radial-gradient(ellipse 48% 55% at 50% 50%, rgba(107,77,255,0.45) 0%, transparent 70%);
        filter:blur(48px); }
      .cam { position:absolute; right:48px; top:40px; width:520px; height:980px; border-radius:24px; overflow:hidden;
        box-shadow:0 0 80px rgba(59,110,255,0.5), 0 24px 80px rgba(0,0,0,0.55); background:#111; }
      .cam img { width:100%; height:100%; object-fit:cover; object-position:center top; }
      .copy { position:absolute; left:72px; top:200px; width:980px; }
      .eye { color:#F5A623; font-size:18px; font-weight:700; letter-spacing:0.14em; }
      .row { display:flex; align-items:center; gap:16px; margin:16px 0 28px; }
      .badge { width:48px; height:48px; border-radius:999px; display:grid; place-items:center; color:#fff; font-weight:800;
        box-shadow:0 0 0 2px #F5A623, 0 0 24px rgba(245,166,35,0.5); background:rgba(245,166,35,0.15); }
      .kick { font-size:22px; font-weight:800; color:rgba(255,255,255,0.5); letter-spacing:0.04em; text-transform:uppercase; }
      .nodes { display:flex; gap:18px; margin-bottom:36px; }
      .node { flex:1; padding:22px 18px; border-radius:16px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); font-weight:800; font-size:18px; text-align:center; }
      .node em { display:block; font-style:normal; color:#F5A623; font-size:12px; letter-spacing:0.12em; margin-bottom:8px; }
      ul { list-style:none; } li { font-size:28px; font-weight:700; line-height:1.35; margin-bottom:16px; padding-left:28px; position:relative; }
      li::before { content:''; position:absolute; left:0; top:14px; width:12px; height:12px; border-radius:50%; background:#F5A623; box-shadow:0 0 12px rgba(245,166,35,0.6); }
      li span { color:#F5A623; }
    </style>
    <div class="grid"></div><div class="bloom"></div>
    <div class="tag">__TITLE__</div><div class="subtag">__SUB__</div>
    <div class="copy">
      <div class="eye">AGENTIC AI</div>
      <div class="row"><div class="badge">●</div><div class="kick">Metode tanpa koding</div></div>
      <div class="nodes">
        <div class="node"><em>01</em>PROMPT</div>
        <div class="node"><em>02</em>AI AGENT</div>
        <div class="node"><em>03</em>EXECUTE</div>
      </div>
      <ul>
        <li>Kustomisasi <span>Odoo</span> lewat AI, bukan script manual</li>
        <li>Satu alur: prompt → agent → hasil langsung</li>
        <li>Cocok untuk demo Studio & API key</li>
      </ul>
    </div>
    <div class="cam"><img src="cam-tall.jpg" /></div>`,
  },
  "1c-demo": {
    title: "Option 1 · Demo-reconstruct",
    sub: "Contrast — dark stage + soft mockup panel",
    html: `
    <style>${shared}
      body { background:#05070A; color:#fff; }
      .tag { color:#F5A623; } .subtag { color:rgba(255,255,255,0.55); }
      .grid { position:absolute; inset:0; background-image:
        radial-gradient(ellipse 70% 60% at 36% 45%, rgba(28,48,88,0.55) 0%, transparent 70%),
        linear-gradient(rgba(90,130,180,0.08) 1px, transparent 1px),
        linear-gradient(90deg, rgba(90,130,180,0.08) 1px, transparent 1px);
        background-size:auto,96px 96px,96px 96px; }
      .bloom { position:absolute; right:-40px; bottom:-40px; width:700px; height:700px;
        background:radial-gradient(ellipse 55% 55% at 60% 50%, rgba(59,110,255,0.55) 0%, transparent 70%); filter:blur(40px); }
      .panel { position:absolute; left:64px; top:120px; width:1180px; height:860px; border-radius:28px; overflow:hidden; background:#0E1116;
        box-shadow:0 28px 80px rgba(0,0,0,0.55); }
      .title { position:absolute; left:64px; top:48px; }
      .title .eye { color:#F5A623; font-size:15px; font-weight:700; letter-spacing:0.14em; }
      .title h2 { font-size:28px; font-weight:800; margin-top:6px; }
      .cam { position:absolute; right:48px; bottom:48px; width:300px; height:450px; border-radius:24px; overflow:hidden;
        box-shadow:0 0 60px rgba(59,110,255,0.45), 0 18px 48px rgba(0,0,0,0.5); background:#111; }
      .cam img { width:100%; height:100%; object-fit:cover; object-position:center top; }
    </style>
    <div class="grid"></div><div class="bloom"></div>
    <div class="tag">__TITLE__</div><div class="subtag">__SUB__</div>
    <div class="title"><div class="eye">DIGRESSION</div><h2>ChatGPT — composer typing</h2></div>
    <div class="panel"><div class="demo-chat">
      <div class="demo-top">CHATGPT · STYLIZED MOCKUP</div>
      <div class="demo-msg">Jelaskan cara pasang app menu di Odoo Studio tanpa koding.</div>
      <div class="demo-msg user">Tolong buatkan 1 app menu untuk toko material.</div>
      <div class="demo-composer"><span>Ask anything — agentic workflow…</span><div class="demo-send">↑</div></div>
    </div></div>
    <div class="cam"><img src="cam-tall.jpg" /></div>`,
  },
  "2a-explainer": {
    title: "Option 2 · Explainer",
    sub: "Soft studio — same float language as screen-work",
    html: `
    <style>${shared}
      body { background:#F3F1EC; color:#1a1a1a; }
      .tag { color:#C45C26; } .subtag { color:#6a655c; }
      .wash { position:absolute; inset:0; background:
        radial-gradient(ellipse 80% 70% at 30% 40%, rgba(255,255,255,0.9) 0%, transparent 60%),
        radial-gradient(ellipse 50% 50% at 85% 20%, rgba(196,92,38,0.06) 0%, transparent 55%),
        linear-gradient(180deg,#F7F5F0 0%,#EDE9E1 100%); }
      .cam { position:absolute; right:64px; top:80px; width:480px; height:900px; border-radius:36px; overflow:hidden; background:#111;
        box-shadow:0 4px 12px rgba(0,0,0,0.04), 0 28px 70px rgba(0,0,0,0.16); }
      .cam img { width:100%; height:100%; object-fit:cover; object-position:center top; }
      .copy { position:absolute; left:80px; top:180px; width:1000px; }
      .eye { color:#C45C26; font-size:16px; font-weight:800; letter-spacing:0.16em; }
      h1 { font-family:'Fraunces',Georgia,serif; font-size:64px; font-weight:500; line-height:1.1; margin:18px 0 28px; max-width:14ch; }
      .nodes { display:flex; gap:14px; margin-bottom:40px; }
      .node { flex:1; padding:20px; border-radius:20px; background:#fff; box-shadow:0 10px 30px rgba(0,0,0,0.06); font-weight:800; font-size:17px; }
      .node em { display:block; font-style:normal; color:#C45C26; font-size:11px; letter-spacing:0.14em; margin-bottom:8px; }
      ul { list-style:none; } li { font-size:26px; font-weight:700; margin-bottom:14px; color:#2a2a2a; }
      li span { color:#C45C26; }
    </style>
    <div class="wash"></div>
    <div class="tag">__TITLE__</div><div class="subtag">__SUB__</div>
    <div class="copy">
      <div class="eye">AGENTIC AI</div>
      <h1>Metode tanpa koding</h1>
      <div class="nodes">
        <div class="node"><em>01</em>Prompt</div>
        <div class="node"><em>02</em>AI Agent</div>
        <div class="node"><em>03</em>Execute</div>
      </div>
      <ul>
        <li>Kustomisasi <span>Odoo</span> lewat AI, bukan script</li>
        <li>Satu alur: prompt → agent → hasil</li>
        <li>Siap lanjut ke screen-work putih</li>
      </ul>
    </div>
    <div class="cam"><img src="cam-tall.jpg" /></div>`,
  },
  "2c-demo": {
    title: "Option 2 · Demo-reconstruct",
    sub: "Soft studio — floated mockup on light stage (matches B)",
    html: `
    <style>${shared}
      body { background:#F3F1EC; color:#1a1a1a; }
      .tag { color:#C45C26; } .subtag { color:#6a655c; }
      .wash { position:absolute; inset:0; background:linear-gradient(180deg,#F7F5F0 0%,#EDE9E1 100%); }
      .panel { position:absolute; left:80px; top:130px; width:1160px; height:820px; border-radius:40px; overflow:hidden; background:#111;
        box-shadow:0 4px 12px rgba(0,0,0,0.04), 0 28px 70px rgba(0,0,0,0.14); }
      .title { position:absolute; left:80px; top:48px; }
      .title .eye { color:#C45C26; font-size:14px; font-weight:800; letter-spacing:0.14em; }
      .title h2 { font-family:'Fraunces',Georgia,serif; font-size:38px; font-weight:500; margin-top:4px; }
      .cam { position:absolute; right:64px; bottom:56px; width:280px; height:420px; border-radius:28px; overflow:hidden; background:#111;
        box-shadow:0 4px 10px rgba(0,0,0,0.05), 0 18px 40px rgba(0,0,0,0.14); }
      .cam img { width:100%; height:100%; object-fit:cover; object-position:center top; }
    </style>
    <div class="wash"></div>
    <div class="tag">__TITLE__</div><div class="subtag">__SUB__</div>
    <div class="title"><div class="eye">DIGRESSION</div><h2>ChatGPT — composer typing</h2></div>
    <div class="panel"><div class="demo-chat">
      <div class="demo-top">CHATGPT · STYLIZED MOCKUP</div>
      <div class="demo-msg">Jelaskan cara pasang app menu di Odoo Studio tanpa koding.</div>
      <div class="demo-msg user">Tolong buatkan 1 app menu untuk toko material.</div>
      <div class="demo-composer"><span>Ask anything — agentic workflow…</span><div class="demo-send">↑</div></div>
    </div></div>
    <div class="cam"><img src="cam-tall.jpg" /></div>`,
  },
  "3a-explainer": {
    title: "Option 3 · Explainer",
    sub: "Paper board — bright teaching surface",
    html: `
    <style>${shared}
      body { background:#FAFAF8; color:#111; }
      .tag { color:#111; } .subtag { color:#666; }
      .rule { position:absolute; left:80px; right:80px; top:120px; height:1px; background:#111; }
      .copy { position:absolute; left:80px; top:160px; width:1100px; }
      .eye { font-size:14px; font-weight:800; letter-spacing:0.2em; }
      h1 { font-family:'Fraunces',Georgia,serif; font-size:72px; line-height:1.05; margin:20px 0 32px; max-width:16ch; }
      .flow { display:flex; align-items:center; gap:20px; margin-bottom:48px; font-weight:800; font-size:20px; }
      .n { padding:14px 22px; border:2px solid #111; border-radius:999px; background:#fff; }
      .arrow { opacity:0.4; }
      ul { list-style:none; max-width:720px; }
      li { font-size:28px; font-weight:600; margin-bottom:18px; padding-bottom:14px; border-bottom:1px solid rgba(0,0,0,0.12); }
      li strong { font-weight:800; }
      .cam { position:absolute; right:72px; bottom:64px; width:300px; height:450px; border-radius:28px; overflow:hidden; background:#111;
        box-shadow:0 18px 48px rgba(0,0,0,0.18); }
      .cam img { width:100%; height:100%; object-fit:cover; object-position:center top; }
    </style>
    <div class="tag">__TITLE__</div><div class="subtag">__SUB__</div>
    <div class="rule"></div>
    <div class="copy">
      <div class="eye">AGENTIC AI</div>
      <h1>Metode tanpa koding</h1>
      <div class="flow">
        <div class="n">Prompt</div><div class="arrow">→</div>
        <div class="n">AI Agent</div><div class="arrow">→</div>
        <div class="n">Execute</div>
      </div>
      <ul>
        <li><strong>Odoo</strong> dikustomisasi lewat AI, bukan script manual</li>
        <li>Satu alur kerja: prompt → agent → hasil langsung</li>
        <li>Lanjut ke demo produk sebagai soft float</li>
      </ul>
    </div>
    <div class="cam"><img src="cam-tall.jpg" /></div>`,
  },
  "3c-demo": {
    title: "Option 3 · Demo-reconstruct",
    sub: "Paper board — white stage + floated product window",
    html: `
    <style>${shared}
      body { background:#FAFAF8; color:#111; }
      .tag { color:#111; } .subtag { color:#666; }
      .panel { position:absolute; left:200px; top:140px; width:1280px; height:780px; border-radius:40px; overflow:hidden; background:#0b0b0b;
        box-shadow:0 4px 12px rgba(0,0,0,0.04), 0 32px 80px rgba(0,0,0,0.16); }
      .title { position:absolute; left:80px; top:48px; }
      .title .eye { font-size:13px; font-weight:800; letter-spacing:0.18em; }
      .title h2 { font-family:'Fraunces',Georgia,serif; font-size:40px; margin-top:6px; }
      .cam { position:absolute; right:72px; bottom:64px; width:280px; height:420px; border-radius:28px; overflow:hidden; background:#111;
        box-shadow:0 18px 48px rgba(0,0,0,0.18); }
      .cam img { width:100%; height:100%; object-fit:cover; object-position:center top; }
    </style>
    <div class="tag">__TITLE__</div><div class="subtag">__SUB__</div>
    <div class="title"><div class="eye">DIGRESSION</div><h2>ChatGPT — composer typing</h2></div>
    <div class="panel"><div class="demo-chat">
      <div class="demo-top">CHATGPT · STYLIZED MOCKUP</div>
      <div class="demo-msg">Jelaskan cara pasang app menu di Odoo Studio tanpa koding.</div>
      <div class="demo-msg user">Tolong buatkan 1 app menu untuk toko material.</div>
      <div class="demo-composer"><span>Ask anything — agentic workflow…</span><div class="demo-send">↑</div></div>
    </div></div>
    <div class="cam"><img src="cam-tall.jpg" /></div>`,
  },
};

for (const [id, page] of Object.entries(pages)) {
  const body = page.html
    .replace("__TITLE__", page.title)
    .replace("__SUB__", page.sub);
  const html = `<!doctype html><html><head><meta charset="UTF-8"><title>${page.title}</title></head><body>${body}</body></html>`;
  const file = path.join(__dirname, `${id}.html`);
  writeFileSync(file, html);
  const uri = `file:///${file.replace(/\\/g, "/")}`;
  const shot = path.join(outDir, `${id}.png`);
  const r = spawnSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--window-size=1920,1080",
      `--screenshot=${shot}`,
      uri,
    ],
    { encoding: "utf8" },
  );
  console.log(id, r.status === 0 ? "ok" : "fail", shot);
}
console.log("done");
