import { chromium, expect, test, type CDPSession } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

type Event = { name: string; ph: string; ts: number; dur?: number; pid: number; tid: number;
  args?: { data?: { functionName?: string; url?: string } } };

function profileRecorder(cdp: CDPSession) {
  const trace: Event[] = [];
  let total = 0;
  let name = "";
  cdp.on("Tracing.dataCollected", data => trace.push(...data.value as unknown as Event[]));
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  let before: Record<string, number> = {};
  const marks: Array<Record<string, unknown>> = [];
  async function start(label: string) {
    name = label;
    trace.length = 0;
    before = await metrics();
    await cdp.send("Tracing.start", { categories: "devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline.stack", transferMode: "ReportEvents" });
  }
  async function stop() {
    const after = await metrics();
    const done = new Promise<void>(resolve => cdp.once("Tracing.tracingComplete", () => resolve()));
    await cdp.send("Tracing.end");
    await done;
    const selected = trace.filter(event => event.ph === "X");
    total += trace.length;
    const stats = Object.fromEntries(["Layout","UpdateLayoutTree","FireAnimationFrame","FunctionCall","RunTask"].map(kind => {
      const events = selected.filter(event => event.name === kind);
      const durations = events.map(e => (e.dur ?? 0)/1000);
      return [kind,{ count: events.length, ms: +durations.reduce((a,b)=>a+b,0).toFixed(2), max: +Math.max(0,...durations).toFixed(2) }];
    }));
    const callbacks = new Map<string, number>();
    for (const e of selected) if (e.name === "FunctionCall" && e.args?.data?.functionName) {
      const f=e.args.data.functionName;
      callbacks.set(f,(callbacks.get(f)??0)+1);
    }
    const delta = Object.fromEntries(["LayoutCount","RecalcStyleCount","LayoutDuration","ScriptDuration","TaskDuration"].map(k => [
      k, +(((after[k]??0)-(before[k]??0))*(k.endsWith("Duration")?1000:1)).toFixed(2),
    ]));
    const mark={ name, delta, stats, callbacks:[...callbacks].sort((a,b)=>b[1]-a[1]).slice(0,16) };
    marks.push(mark);
    console.log(JSON.stringify(mark));
    return { mark, raw: trace.slice() };
  }
  return { start, stop, all:()=>({ total, marks }) };
}

if (process.env.DECK_DOM_PROFILE === "1") test("capture Chrome DOM traces for cold load, viewport resize, drag hold, and layout restore", async ({}, info) => {
  test.setTimeout(120_000);
  const count = 12, postsPerPane = 32, rich = process.env.DECK_PROFILE_PLAIN !== "1";
  const id = (n:number)=>n.toString(36).padStart(26,"0");
  const who={id:"u".repeat(26),username:"profile-qa",first_name:"Profile",last_name:"QA",notify_props:{}};
  const team={id:"t".repeat(26),name:"profile-qa",display_name:"Performance QA"};
  const channels=Array.from({length:count},(_,i)=>({id:id(i+200),name:"channel-"+i,display_name:"Profile channel "+i,team_id:team.id,type:"O"}));
  const columns=channels.map((c,i)=>({id:"profile-"+i,type:"channelWatch",teamId:team.id,channelId:c.id,teamLabel:team.display_name,channelLabel:c.display_name,row:Math.floor(i/3),width:240+i%3*60}));
  const posts = new Map(channels.map((c,i)=>{
    const feed=Array.from({length:postsPerPane},(_,j)=>({id:id(1000+i*postsPerPane+j),user_id:who.id,channel_id:c.id,
      create_at:1700000000000-j*34_000,update_at:1700000000000-j*34_000,delete_at:0,type:"",root_id:"",props:{},
      message:rich?
        "Release "+i+" / entry "+j+"\n\n- **First action** [Open notes](https://example.invalid/notes)\n- Second action\n  - Nested note with extra text on changing widths\n- Third action\n\n"+
          "The uniquely numbered build "+(i*postsPerPane+j)+" has a long list of changes. ".repeat(6)+
          "\n\n"+String.fromCharCode(96).repeat(3)+"ts\nconst build = "+(i*postsPerPane+j)+";\n  keepIndent();\n"+String.fromCharCode(96).repeat(3):
        "Plain update "+i+"-"+j+" ready.",
    }));
    return [c.id,{order:feed.map(p=>p.id),posts:Object.fromEntries(feed.map(p=>[p.id,p]))}];
  }));
  const server=createServer((req,res)=>{
    const url=new URL(req.url??"/","http://127.0.0.1");
    if(!url.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type","text/html;charset=utf-8");
      res.end('<!doctype html><body class="app__body"><div id="root"><main class="app__content">Performance profiling fixture</main></div></body>'); return;
    }
    const p=url.pathname.slice(7), cid=/^\/channels\/([a-z0-9]{26})(?:\/|$)/.exec(p)?.[1];
    let data:unknown=[];
    if(p==="/system/ping")data={status:"OK"};
    else if(p==="/users/me")data=who;
    else if(p==="/users/ids")data=[who];
    else if(p==="/users/me/teams")data=[team];
    else if(p.startsWith("/config/client"))data={CollapsedThreads:"disabled"};
    else if(cid&&p.endsWith("/posts"))data=posts.get(cid)??{order:[],posts:{}};
    else if(cid&&p.endsWith("/members/"+who.id))data={channel_id:cid,user_id:who.id,last_viewed_at:0};
    else if(p.includes("/channels/name/"))data=channels[0];
    else if(cid)data=channels.find(c=>c.id===cid)??{};
    else if(p.endsWith("/channels")||p==="/channels/ids")data=channels;
    else if(p.includes("/threads"))data={total:0,threads:[]};
    res.setHeader("Content-Type","application/json");res.end(JSON.stringify(data));
  });
  await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
  const origin="http://127.0.0.1:"+(server.address() as {port:number}).port;
  const route="/profile-qa/channels/channel-0";
  const temp=await fs.realpath(os.tmpdir());
  const profile=await fs.mkdtemp(path.join(temp,"deck-dom-profile-"));
  const dist=path.resolve(process.env.MM_DECK_EXTENSION_PATH??"dist");
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>>|undefined;
  try {
    const style=process.env.DECK_PROFILE_STYLE==="compact"?"compact":"mattermost";
    context=await chromium.launchPersistentContext(profile,{channel:"chromium",headless:true,viewport:{width:1860,height:1250},
      args:["--disable-extensions-except="+dist,"--load-extension="+dist]});
    const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker");
    await (await waitForInstalledOptions(context,worker)).close();
    await worker.evaluate(({origin,columns,style})=>chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1":origin,"mattermostDeck.language.v1":"en","mattermostDeck.theme.v1":"light",
      "mattermostDeck.drawerOpen.v1":1,"mattermostDeck.preferredRailWidth.v1":"1160","mattermostDeck.railWidth.v1":1160,
      "mattermostDeck.layoutMode.v1":"twoRows","mattermostDeck.layout.v1":columns,"mattermostDeck.autoFitPaneWidths.v1":true,
      // Settings read strings. A number silently restores 45s polling during a long run.
      "mattermostDeck.pollingIntervalSeconds.v1":"300","mattermostDeck.postDisplayStyle.v1":style,
    }),{origin,columns,style});
    const page=await context.newPage(), cdp=await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await page.addInitScript(()=>window.addEventListener("error",evt=>{
      if(/ResizeObserver loop/i.test(evt.message)) document.documentElement.dataset.profileResizeWarning=evt.message;
    }));
    const recorder=profileRecorder(cdp);
    const files: string[]=[];
    const start=recorder.start;
    const stop=async(label:string)=>{
      const {raw,mark}=await recorder.stop();
      const file=info.outputPath(label+".trace.json");
      await fs.writeFile(file,JSON.stringify({traceEvents:raw}));
      files.push(file);
      return mark;
    };
    const inspect=(selector="")=>worker.evaluate(async({url,selector})=>{
      const tab=(await chrome.tabs.query({})).find(x=>x.url===url);if(tab?.id===undefined)return null;
      const [out]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[selector],func:selector=>{
        const host=document.querySelector<HTMLElement>("#mattermost-deck-root"),root=host&&chrome.dom.openOrClosedShadowRoot(host);
        if(!root)return null;
        const el=selector?root.querySelector(selector):null;
        if(el?.closest(".deck-add-menu"))el.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
        const r=el?.getBoundingClientRect();
        const rows=[...root.querySelectorAll(".deck-row-scroll")].map(row=>[...row.querySelectorAll<HTMLElement>("[data-pane-id]")].map(e=>e.dataset.paneId));
        return {rows,auto:!!root.querySelector("[data-auto-pane-widths]"),panes:root.querySelectorAll("[data-pane-id]").length,
          contentPanes:[...root.querySelectorAll("[data-pane-id]")].filter(e=>e.querySelector("[data-deck-post-id]")).length,
          pending:root.querySelectorAll("[data-deck-preview-provisional]").length,active:!!root.querySelector(".deck-drop-placeholder"),
          warning:document.documentElement.dataset.profileResizeWarning??null,
          target:r&&r.width&&r.height?{x:r.x+r.width/2,y:r.y+r.height/2}:null};
      }});return out.result??null;
    },{url:origin+route,selector});
    const point=async(s:string)=>{
      await expect.poll(async()=>(await inspect(s))?.target,{message:s}).toBeTruthy();return (await inspect(s))!.target!;
    };
    const click=async(s:string)=>{const q=await point(s);await page.mouse.click(q.x,q.y);};
    const ready=async(n=count)=>{await expect.poll(inspect,{timeout:20000}).toMatchObject({panes:n,contentPanes:n,pending:0});};
    const viewport={width:1860,height:1250};
    const warn: Array<{phase:string;message:string}>=[];const warning=async(phase:string)=>{const s=await inspect();if(s?.warning)warn.push({phase,message:s.warning});};
    await start("cold-load");
    await page.goto(origin+route,{waitUntil:"domcontentloaded"});
    await ready();
    await page.waitForTimeout(400);
    await stop("01-cold");
    await warning("cold");
    await start("quiet-after-load");
    await page.waitForTimeout(850);
    await stop("02-idle-after-load");
    await expect.poll(inspect).toMatchObject({auto:true});
    await start("viewport-resize");
    for(let i=0;i<12;i++) await page.setViewportSize({...viewport,width:i%2===0?1050+i*8:1860});
    await stop("03-viewport");
    await page.waitForTimeout(550);
    const begin=".deck-views-wrap > button", entry="[data-view-pane-reorder]";
    await click(begin);await click(entry);
    const from=await point('[data-pane-id="profile-0"] [data-pane-order-grip]');
    const to=await point('[data-pane-id="profile-4"] [data-pane-order-grip]');
    await page.mouse.move(from.x,from.y);
    await page.mouse.down();
    await page.mouse.move(from.x+34,from.y,{steps:4});
    await expect.poll(inspect).toMatchObject({active:true});
    await start("stationary-pointer-hold");
    await page.waitForTimeout(900);
    const held = await stop("04-drag-hold");
    if (process.env.DECK_DOM_PROFILE_ENFORCE === "1") {
      expect(held.callbacks.find(([name]) => name === "locate")?.[1] ?? 0).toBeLessThanOrEqual(2);
      expect(held.delta.LayoutCount).toBeLessThanOrEqual(3);
    }
    await start("drag-across-rows");
    await page.mouse.move(to.x+16,to.y,{steps:24});
    await stop("05-cross-row");
    await page.waitForTimeout(50);
    await start("hold-across-rows");
    await page.waitForTimeout(650);
    const movedHold = await stop("05a-hold-after-cross-row");
    if (process.env.DECK_DOM_PROFILE_ENFORCE === "1") {
      expect(movedHold.callbacks.find(([name]) => name === "flush")?.[1] ?? 0).toBe(0);
      expect(movedHold.delta.LayoutCount).toBeLessThanOrEqual(4);
    }
    await page.mouse.up();
    await start("settle-after-drop");
    await page.waitForTimeout(620);
    await stop("05b-drop-settle");
    await start("confirm-reorder");
    await click("[data-pane-order-done]");
    await expect.poll(async()=> (await inspect())?.active).toBe(false);
    await expect.poll(async()=> (await inspect())?.rows[1]).toContain("profile-0");
    await page.waitForTimeout(450);
    await stop("06-confirm");
    await warning("moved");
    const more=".deck-actions-button", importer='[data-deck-menu-action="import"]';
    async function dialog() {
      await click(more);
      const [chooser]=await Promise.all([page.waitForEvent("filechooser",{timeout:9000}),click(importer)]);
      return chooser;
    }
    async function setLayout(chooser:Awaited<ReturnType<typeof dialog>>,list:typeof columns) {
      await chooser.setFiles({name:"layout-profile.json",mimeType:"application/json",
        buffer:Buffer.from(JSON.stringify({columns:list,layoutMode:"twoRows",autoFitPaneWidths:true}))});
    }
    await setLayout(await dialog(),columns.slice(0,1));
    await ready(1);
    await page.waitForTimeout(350);
    const chooser=await dialog();
    await start("restore-12-rich-panes");
    await setLayout(chooser,columns);
    await ready();
    await page.waitForTimeout(480);
    await stop("07-restore");
    await warning("restore");
    await start("quiet-after-restore");
    await page.waitForTimeout(850);
    const idle = await stop("08-idle-after-restore");
    if (process.env.DECK_DOM_PROFILE_ENFORCE === "1") {
      expect(idle.delta.LayoutCount).toBeLessThanOrEqual(4);
      expect(warn).toEqual([]);
    }
    await start("dpr-change");
    for (const deviceScaleFactor of [1.5, 2, 1]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor, mobile: false });
      expect(await page.evaluate(() => devicePixelRatio)).toBe(deviceScaleFactor);
      await page.waitForTimeout(75);
    }
    await ready();
    await page.waitForTimeout(480);
    await stop("09-dpr-change");
    await warning("dpr");
    await start("quiet-after-dpr");
    await page.waitForTimeout(850);
    const dpiIdle = await stop("10-idle-after-dpr");
    if (process.env.DECK_DOM_PROFILE_ENFORCE === "1") {
      expect(dpiIdle.delta.LayoutCount).toBeLessThanOrEqual(4);
      expect(warn).toEqual([]);
    }
    const summary={style,rich,fixture:{count,postsPerPane},warn,files,...recorder.all()};
    await fs.writeFile(info.outputPath("summary.json"),JSON.stringify(summary,null,2));
    await info.attach("profile-summary",{body:JSON.stringify(summary,null,2),contentType:"application/json"});
    console.log("TRACE_SUMMARY "+info.outputPath("summary.json"));
  } finally {
    try { await context?.close(); } finally {
      await new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections();});
      const actual=await fs.realpath(profile).catch(()=>null);
      if(actual&&path.dirname(actual)===temp&&path.basename(actual).startsWith("deck-dom-profile-"))await fs.rm(actual,{recursive:true,force:true}).catch(()=>{});
    }
  }
});
