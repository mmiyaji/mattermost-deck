import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const [style, rows, auto] of [["mattermost", 2, false], ["compact", 3, true]] as const) {
  test(style + " keeps row scrolling independent of the outer full-height scroll", async () => {
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test team" };
    const viewer = { id: "v".repeat(26), username: "viewer", notify_props: {} };
    const channel = { id: "c".repeat(26), team_id: team.id, type: "O", name: "town-square", display_name: "Test workspace" };
    const post = { id: "p".repeat(26), user_id: viewer.id, channel_id: channel.id, create_at: Date.now(), message: "Reading position" };
    let postReads = 0;
    const server = createServer((req, res) => {
      const p = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type", "text/html;charset=utf-8");
        res.end('<!doctype html><body class="app__body"><main id="root" class="app__content">Scroll QA</main></body>');
        return;
      }
      let data: unknown = [];
      if (p.endsWith("/system/ping")) data = { status: "OK" };
      else if (p.endsWith("/users/me")) data = viewer;
      else if (p.endsWith("/users/ids")) data = [viewer];
      else if (p.endsWith("/users/me/teams")) data = [team];
      else if (p.endsWith("/channels") || p.endsWith("/channels/ids")) data = [channel];
      else if (p.includes("/channels/name/") || p.endsWith("/channels/" + channel.id)) data = channel;
      else if (p.endsWith("/posts")) { postReads++; data = { order: [post.id], posts: { [post.id]: post } }; }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + (server.address() as {port:number}).port;
    const tmp = path.resolve(os.tmpdir());
    const profile = await fs.mkdtemp(path.join(tmp, "deck-full-height-scroll-"));
    const extension = path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
    const dpr = style === "compact" ? 2 : 1.25;
    const officialIcon = [...await fs.readFile(path.join(extension, "assets/icons/icon-128.png"))];
    let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      context = await chromium.launchPersistentContext(profile, {channel:"chromium",headless:true, viewport:{width:1600,height:900},deviceScaleFactor:dpr,
        args:["--disable-extensions-except="+extension,"--load-extension="+extension]});
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      await (await waitForInstalledOptions(context, worker)).close();
      const layout = [
        { id:"tall",type:"channelWatch",width:270,row:0,fullHeight:true,teamId:team.id,channelId:channel.id },
        ...Array.from({length: rows},(_,row) => [
          { id:"favorites-"+row,type:"favorites",width:242,row },
          { id:"saved-"+row,type:"saved",width:290,row },
          { id:"diagnostic-"+row,type:"diagnostics",width:260,row },
        ]).flat(),
      ];
      const configure = (width: number) => worker.evaluate(({origin,width,layout,auto,style})=>chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1":origin, "mattermostDeck.language.v1":"en", "mattermostDeck.theme.v1":"light",
        "mattermostDeck.postDisplayStyle.v1":style, "mattermostDeck.drawerOpen.v1":1,
        "mattermostDeck.layoutMode.v1":"twoRows", "mattermostDeck.layout.v1":layout, "mattermostDeck.autoFitPaneWidths.v1":auto,
        "mattermostDeck.railWidth.v1":width, "mattermostDeck.preferredRailWidth.v1":String(width), "mattermostDeck.pollingIntervalSeconds.v1":3600,
      }),{origin,width,layout,auto,style});
      const narrowWidth = style === "compact" ? 360 : 415;
      await configure(narrowWidth);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror",error=>errors.push(error.message));
      await page.goto(origin+"/testteam/channels/town-square");
      await page.bringToFront();
      const view = (action?: "focus"|"right"|"left"|"row0"|"row1"|"mark") => worker.evaluate(async({origin,action})=>{
        const tab=(await chrome.tabs.query({})).find(x=>x.url?.startsWith(origin));
        if(tab?.id==null)return null;
        const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[action ?? ""],func:action=>{
          const host=document.getElementById("mattermost-deck-root"), root=host&&chrome.dom.openOrClosedShadowRoot(host);
          const outer=root?.querySelector<HTMLElement>(".deck-scroll-wrap"), right=root?.querySelector<HTMLElement>(".deck-spanning-rows");
          const tall=root?.querySelector<HTMLElement>('[data-pane-id="tall"][data-pane-full-height]');
          const rows=[...root?.querySelectorAll<HTMLElement>(".deck-row-scroll")??[]];
          if(!outer||!right||!tall||!rows.length)return null;
          if(action==="focus")outer.focus({preventScroll:true});
          if(action==="right")outer.scrollLeft=outer.scrollWidth;
          if(action==="left")outer.scrollLeft=0;
          if(action==="row0")rows[0].scrollLeft=rows[0].scrollWidth;
          if(action==="row1")rows[1].scrollLeft=rows[1].scrollWidth;
          if(action==="mark")tall.dataset.retainedWhileScrolling="true";
          const outerBox=outer.getBoundingClientRect(), rightBox=right.getBoundingClientRect(), tallBox=tall.getBoundingClientRect();
          return {enabled:outer.dataset.fullHeightScroll==="true",offset:outer.scrollLeft,
            railWidth:Math.round(root?.querySelector(".deck-shell")?.getBoundingClientRect().width??0),
            max:outer.scrollWidth-outer.clientWidth, focus:root?.activeElement===outer,
            wide:Math.round(rightBox.width), edge:Math.round(rightBox.left-outerBox.left), tallWidth:Math.round(tallBox.width),
            tallVisible:tallBox.right>outerBox.left+1 && tallBox.left<outerBox.right-1,
            rightFits:rightBox.right<=outerBox.right+1, tag:tall.dataset.retainedWhileScrolling,
            hasPosts:!!tall.querySelector("[data-deck-post-id]"), rows:rows.map(r=>({x:r.scrollLeft,max:r.scrollWidth-r.clientWidth})),
          };
        }});
        return result??null;
      },{origin,action});
      await expect.poll(()=>view(),{timeout:15000}).toMatchObject({enabled:true,offset:0,railWidth:narrowWidth,tallVisible:true,hasPosts:true,rightFits:false});
      const initial=(await view("mark"))!;
      expect(initial.max).toBeGreaterThan(200);
      expect(initial.wide).toBeGreaterThan(narrowWidth - 30);
      expect(initial.rows[0].max).toBeGreaterThan(0);
      const readsBefore=postReads;
      expect((await view("focus"))?.focus).toBe(true);
      await page.keyboard.press("ArrowRight");
      await expect.poll(async()=>(await view())?.offset).toBeGreaterThan(0);
      await view("right");
      await expect.poll(()=>view()).toMatchObject({offset:initial.max,tallVisible:false,tallWidth:initial.tallWidth,
        wide:initial.wide,rightFits:true,tag:"true"});
      const movedFirst=(await view("row0"))!;
      expect(movedFirst.offset).toBe(initial.max);
      expect(movedFirst.rows[0].x).toBeGreaterThan(0);
      expect(movedFirst.rows[1].x).toBe(0);
      const movedSecond=(await view("row1"))!;
      expect(movedSecond.rows[0].x).toBe(movedFirst.rows[0].x);
      expect(movedSecond.rows[1].x).toBeGreaterThan(0);
      expect(movedSecond.offset).toBe(initial.max);
      const back=(await view("left"))!;
      expect(back).toMatchObject({offset:0,tallVisible:true,tag:"true",wide:initial.wide});
      expect(back.rows.map(r=>r.x)).toEqual(movedSecond.rows.map(r=>r.x));
      expect(postReads).toBe(readsBefore);

      await configure(900);
      await page.reload();
      await expect.poll(()=>view(),{timeout:15000}).toMatchObject({enabled:false,railWidth:900,max:0,tallVisible:true,rightFits:true});
      const drawer = (focus = false) => worker.evaluate(async({origin,focus,officialIcon}) => {
        const tab=(await chrome.tabs.query({})).find(x=>x.url?.startsWith(origin));
        if(tab?.id==null)return null;
        return (await chrome.scripting.executeScript({target:{tabId:tab.id},args:[{focus,officialIcon}],func:async({focus,officialIcon})=>{
          const host=document.getElementById("mattermost-deck-root"),root=host&&chrome.dom.openOrClosedShadowRoot(host);
          const shell=root?.querySelector(".deck-shell"), button=shell?.querySelector<HTMLButtonElement>(".deck-drawer-toggle");
          if(!shell||!button)return null;
          if(focus)button.focus({preventScroll:true});
          const {x,y,width:w,height:h}=button.getBoundingClientRect();
          const shellBox=shell.getBoundingClientRect();
          const brand=button.querySelector<HTMLCanvasElement>("[data-deck-brand-icon]");
          let officialMark=false;
          let softEdges=false;
          if(brand){
            const pixels=brand.getContext("2d")?.getImageData(0,0,brand.width,brand.height).data;
            const expected=document.createElement("canvas");
            expected.width=brand.width;
            expected.height=brand.height;
            const ctx=expected.getContext("2d")!;
            const image=await createImageBitmap(new Blob([Uint8Array.from(officialIcon)],{type:"image/png"}));
            ctx.imageSmoothingQuality="high";
            ctx.drawImage(image,0,0,expected.width,expected.height);
            image.close();
            const reference=ctx.getImageData(0,0,expected.width,expected.height).data;
            officialMark=!!pixels&&pixels.every((value,i)=>value===reference[i]);
            softEdges=!!pixels&&pixels.some((alpha,i)=>i%4===3&&alpha>0&&alpha<255);
          }
          const corners=[[x+4,y+h*.15],[x+w-4,y+h*.87],[x+4,y+h*.5]].map(([x,y])=>button.contains(root!.elementFromPoint(x,y)));
          return {x,y,w,h,visibleWidth:shellBox.width,narrow:shellBox.width<=54,expandedSized:Math.abs(shellBox.width-900)<=2,covers:Math.abs(w-shellBox.width)<=2&&Math.abs(h-shellBox.height)<=2,
            expanded:button.getAttribute("aria-expanded"),brand:!!brand,
            officialMark,softEdges,physicalSize:brand?.width ?? 0,visualSize:brand ? Math.round(brand.getBoundingClientRect().width) : 0,focused:root?.activeElement===button,label:button.getAttribute("aria-label"),corners};
        }}))[0]?.result??null;
      },{origin,focus,officialIcon});
      const open=(await drawer())!;
      expect(open).toMatchObject({expanded:"true",brand:false,covers:false});
      await page.mouse.click(open.x+open.w/2,open.y+open.h/2);
      await expect.poll(()=>drawer()).toMatchObject({expanded:"false",brand:true,officialMark:true,softEdges:true,physicalSize:28*dpr,visualSize:28,covers:true,corners:[true,true,true],narrow:true});
      if(style==="mattermost"){
        // Change native tab zoom without reopening the rail.
        const setZoom = (zoom: number) => worker.evaluate(async ({origin,zoom})=>{
          const tab=(await chrome.tabs.query({})).find(t=>t.url?.startsWith(origin));
          if(tab?.id==null)throw new Error("fixture tab not found");
          await chrome.tabs.setZoom(tab.id,zoom);
        },{origin,zoom});
        await setZoom(1.2);
        await expect.poll(()=>drawer()).toMatchObject({
          expanded:"false",officialMark:true,softEdges:true,physicalSize:42,visualSize:28,
        });
        await setZoom(1);
        await expect.poll(()=>drawer()).toMatchObject({expanded:"false",officialMark:true,physicalSize:28*dpr});
      }
      const closed=(await drawer())!;
      expect(closed.visibleWidth).toBeLessThanOrEqual(54);
      expect(closed.label).toBeTruthy();
      await page.mouse.click(closed.x+closed.w/2,closed.y+closed.h*.87);
      await expect.poll(()=>drawer()).toMatchObject({expanded:"true",brand:false,expandedSized:true});
      const again=(await drawer())!;
      await page.mouse.click(again.x+again.w/2,again.y+again.h/2);
      await expect.poll(()=>drawer()).toMatchObject({expanded:"false",brand:true});
      expect((await drawer(true))?.focused).toBe(true);
      await page.keyboard.press("Enter");
      await expect.poll(()=>drawer()).toMatchObject({expanded:"true",brand:false,expandedSized:true});
      expect(errors).toEqual([]);
    } finally {
      await context?.close();
      await new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections();});
      if(path.dirname(path.resolve(profile))===tmp&&path.basename(profile).startsWith("deck-full-height-scroll-")){
        await fs.rm(profile,{recursive:true,force:true});
      }
    }
  });
}
