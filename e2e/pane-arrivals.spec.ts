import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const layouts = [
  { mode: "twoRows", postStyle: "mattermost", width: 420, newestAtBottom: true },
  { mode: "row", postStyle: "mattermost", width: 420, newestAtBottom: true },
  { mode: "row", postStyle: "standard", width: 760, newestAtBottom: false },
] as const;
for (const layout of layouts) test(`${layout.mode} / ${layout.postStyle}: Views reveals a hidden pane and jumps to latest without marking read`, async ({}, info) => {
  test.setTimeout(75_000);
  const user = { id: "u".repeat(26), username: "tester" };
  const author = { id: "a".repeat(26), username: "mori" };
  const team = { id: "t".repeat(26), name: "testteam", display_name: "Product" };
  const names = ["General", "Projects", "Releases", "Development"];
  const channels = names.map((display_name, i) => ({ id: String(i + 1).repeat(26), name: display_name.toLowerCase(), display_name, team_id: team.id, type: "O" }));
  const now = Date.now() - 60_000;
  const make = (n: number, i: number, message: string) => ({
    id: String(n + 1) + String(i).padStart(25, "0"),
    channel_id: channels[n].id, user_id: author.id, create_at: now + i * 1000, update_at: now + i * 1000, message,
  });
  const posts = channels.map((_, i) =>
    Array.from({ length: 32 }, (_, j) => make(i, j, names[i] + " history " + j)).reverse());
  const readWrites: string[] = [];
  const srv = createServer((req,res) => {
    const u = new URL(req.url ?? "/", "http://localhost");
    const p = u.pathname.replace(/^\/api\/v4/, "");
    if (!u.pathname.startsWith("/api/v4/")) {
      res.setHeader("Content-Type","text/html; charset=utf-8");
      res.end('<!doctype html><html><body class="app__body"><main id="root" class="app__content"><h1 class="channel-header">Test workspace</h1></main></body></html>');
      return;
    }
    if (req.method !== "GET" && (/\/view$|\/unread$|\/read$/.test(p))) readWrites.push(p);
    const channel = channels.find(ch => p.includes(ch.id)) ?? channels[0];
    let data: unknown = [];
    if (p === "/users/me") data = user;
    else if (p === "/users/ids") data = [user,author];
    else if (p === "/users/me/teams") data = [team];
    else if (p === "/system/ping") data = {status:"OK"};
    else if (p.startsWith("/config/client")) data = {CollapsedThreads:"disabled"};
    else if (p.endsWith("/unread")) data = [{team_id:team.id,msg_count:0,mention_count:0}];
    else if (p.includes("/threads")) data = {total:0,threads:[]};
    else if (p.endsWith("/members/" + user.id)) data = {user_id:user.id,channel_id:channel.id,last_viewed_at:0,mention_count:0};
    else if (p.endsWith("/channels/members")) data = channels.map(ch=>({user_id:user.id,channel_id:ch.id,last_viewed_at:0,mention_count:0}));
    else if (/^\/channels\/[^/]+\/posts$/.test(p)) {
      const rows = Number(u.searchParams.get("page") ?? 0) > 0 ? [] : posts[channels.indexOf(channel)];
      data = {order:rows.map(x=>x.id),posts:Object.fromEntries(rows.map(x=>[x.id,x]))};
    } else if (p.endsWith("/channels/ids") || p.endsWith("/channels")) data = channels;
    else if (/^\/channels\/[^/]+$/.test(p) || p.includes("/channels/name/")) data=channel;
    res.setHeader("Content-Type","application/json"); res.end(JSON.stringify(data));
  });
  const { wsServer: WebSocketServer } = createRequire(import.meta.url)("playwright-core/lib/utilsBundle");
  const ws = new WebSocketServer({server:srv,path:"/api/v4/websocket"});
  let emit: ((post: ReturnType<typeof make>) => void) | undefined;
  ws.on("connection",(socket:any)=>{
    socket.on("message",(raw:Buffer)=>{
      const msg=JSON.parse(String(raw));
      socket.send(JSON.stringify({status:"OK",seq_reply:msg.seq}));
      if(msg.action==="authentication_challenge"){
        socket.send(JSON.stringify({event:"hello",broadcast:{user_id:user.id}}));
        emit=post=>socket.send(JSON.stringify({event:"posted",
          data:{post:JSON.stringify(post),channel_type:"O",team_id:team.id},
          broadcast:{channel_id:post.channel_id}}));
      }
    });
  });
  await new Promise<void>(resolve=>srv.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+(srv.address() as {port:number}).port;
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),"deck-pane-arrivals-e2e-"));
  const ext=path.resolve("dist");
  let ctx: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    ctx=await chromium.launchPersistentContext(profile,{channel:"chromium",headless:true,
      viewport:{width:1560,height:940},ignoreDefaultArgs:["--hide-scrollbars"],
      args:["--disable-extensions-except="+ext,"--load-extension="+ext]});
    const worker=ctx.serviceWorkers()[0]??await ctx.waitForEvent("serviceworker");
    const setup=await waitForInstalledOptions(ctx,worker);
    await worker.evaluate(({base,team,channels,layout})=>chrome.storage.local.set({
      "mattermostDeck.serverUrl.v1":base,
      "mattermostDeck.teamSlug.v1":team.name,
      "mattermostDeck.theme.v1":"light",
      "mattermostDeck.language.v1":"ja",
      "mattermostDeck.postDisplayStyle.v1":layout.postStyle,
      "mattermostDeck.pollingIntervalSeconds.v1":"300",
      "mattermostDeck.wsPat.v1":"test-pat",
      "mattermostDeck.persistPat.v1":"true",
      "mattermostDeck.layoutMode.v1":layout.mode,
      "mattermostDeck.railWidth.v1":layout.width,
      "mattermostDeck.layout.v1":channels.map((channel,i)=>({id:"pane"+i,type:"channelWatch",teamId:team.id,channelId:channel.id,width:305,...(layout.mode==="twoRows" ? {row:i<2?0:1} : {})})),
    }),{base,team,channels,layout});
    const page=await ctx.newPage();
    const url=base+"/testteam/channels/general";
    await page.goto(url);
    await setup.close();
    await page.bringToFront();
    const inspect=(op="" , id="")=>worker.evaluate(async ({url,op,id,layout})=>{
      const tab=(await chrome.tabs.query({})).find(t=>t.url===url);
      if(tab?.id==null) return null;
      const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id}, args:[op,id,layout] as [string,string,typeof layouts[number]],func:(op,id,layout)=>{
        const host=document.getElementById("mattermost-deck-root");
        const root=host && chrome.dom.openOrClosedShadowRoot(host);
        if(!root) return null;
        const rows=[...root.querySelectorAll<HTMLElement>(
          layout.mode==="twoRows"?".deck-row-scroll":".deck-scroll-wrap")];
        const pane=(n:number)=>root.querySelector<HTMLElement>('[data-pane-id="pane'+n+'"]');
        const v=(n:number)=>pane(n)?.querySelector<HTMLElement>(".deck-list-viewport");
        const targetRow = rows[layout.mode === "twoRows" ? 1 : 0];
        if (op === "showTarget" && targetRow) targetRow.scrollLeft = targetRow.scrollWidth;
        if (op === "hideTarget" && targetRow) {
          targetRow.scrollLeft = 0;
          if (layout.mode === "twoRows") rows[0].scrollLeft = 58;
        }
        const views=[...root.querySelectorAll(".deck-views-wrap > button, .deck-actions-button")].find(element=>element.getClientRects().length>0);
        const pos=(e:Element|null|undefined)=>{
          if(!e) return null;
          const b=e.getBoundingClientRect();
          return {x:b.left+b.width/2,y:b.top+b.height/2};
        };
        const row=targetRow?.getBoundingClientRect();
        const three=pane(3)?.getBoundingClientRect();
        const threeViewport=v(3);
        const targetClipped = !!row && !!three && (three.left + three.width / 2 > row.right);
        const firstViewport = v(0);
        return {
          rows:rows.map(row=>row.scrollLeft),
          tops:[0,1,2,3].map(n=>v(n)?.scrollTop??null),
          targetClipped,
          targetScrollRange: threeViewport ? threeViewport.scrollHeight - threeViewport.clientHeight : null,
          targetPoint: targetClipped ? null : pos(threeViewport),
          firstPoint: pos(firstViewport),
          firstGap: firstViewport ? (layout.newestAtBottom
            ? firstViewport.scrollHeight - firstViewport.clientHeight - firstViewport.scrollTop : firstViewport.scrollTop) : null,
          gap:threeViewport?(layout.newestAtBottom?Math.abs(threeViewport.scrollHeight-threeViewport.clientHeight-threeViewport.scrollTop):Math.abs(threeViewport.scrollTop)):null,
          targetPost:!!pane(3)?.querySelector('[data-deck-post-id="'+id+'"]'),
          badge:views?.querySelector("[data-deck-pane-arrivals-count]")?.textContent??null,
          marker:!!pane(3)?.querySelector(".deck-list-separator--arrival"),
          firstNewMarker: (()=>{const node=pane(3)?.querySelector(".deck-list-separator--arrival");const entry=node?.closest("[data-item-index]");const following=layout.newestAtBottom?entry?.nextElementSibling:entry?.previousElementSibling;return following?.querySelector("[data-deck-post-id]")?.getAttribute("data-deck-post-id")??null})(),
          views:pos(views),
          menu:pos(root.querySelector('[data-deck-arrival-pane="pane3"]')),
          menuName:root.querySelector('[data-deck-arrival-pane="pane3"]')?.getAttribute("aria-label")??null,
        };
      }});
      return result??null;
    },{url,op,id,layout});
    const wait=async (f:()=>Promise<unknown>)=>expect.poll(f,{timeout:20000}).toBe(true);
    const historyWheel = layout.newestAtBottom ? -460 : 460;
    const initialTargetPost = posts[3][0].id;
    await expect.poll(async () => {
      const s = await inspect("", initialTargetPost);
      return !!emit && !!s?.firstPoint && s.tops.every(x => x !== null) &&
        s.targetPost && s.gap !== null && s.gap <= 1;
    }, { message: "All feeds and the target latest post must settle before user input" }).toBe(true);
    const first = (await inspect())!.firstPoint!;
    await page.mouse.move(first.x, first.y);
    await page.mouse.wheel(0, historyWheel);
    await expect.poll(async () => (await inspect())?.firstGap ?? 0).toBeGreaterThan(100);

    // Read older posts with genuine browser input while the target is visible.
    // Then clip its row before posting. Setting scrollTop on a clipped list after
    // a WebSocket update can race the list's layout/edge correction.
    await inspect("showTarget");
    await expect.poll(async () => {
      const s = await inspect("", initialTargetPost);
      return !!s?.targetPoint && s.targetPost && (s.targetScrollRange ?? 0) > 100;
    }, { message: "Show the target pane before scrolling it with the wheel" }).toBe(true);
    const point = (await inspect())!.targetPoint!;
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, historyWheel);
    await expect.poll(async () => (await inspect())?.gap ?? 0).toBeGreaterThan(100);
    await inspect("hideTarget");
    await expect.poll(async () => {
      const s = await inspect();
      return s && { targetClipped: s.targetClipped, inHistory: (s.gap ?? 0) > 100, badge: s.badge };
    }).toMatchObject({ targetClipped: true, inHistory: true, badge: null });

    const initial=(await inspect())!;
    const arrivals=[make(3,32,"First incoming test post"),make(3,33,"Latest incoming test post")];
    for(const post of arrivals){posts[3].unshift(post);emit!(post);}
    await expect.poll(async () => {
      const s = await inspect();
      return s && { targetClipped: s.targetClipped, inHistory: (s.gap ?? 0) > 100, badge: s.badge };
    }).toMatchObject({ targetClipped: true, inHistory: true, badge: "1" });
    const before=(await inspect())!;
    expect(before.rows).toEqual(initial.rows);
    before.tops.slice(0,3).forEach((n,i)=>expect(Math.abs(n!-initial.tops[i]!)).toBeLessThanOrEqual(1));
    await page.mouse.click(before.views!.x,before.views!.y);
    await wait(async()=>!!(await inspect())?.menu);
    const opened=(await inspect())!;
    expect(opened.menuName).toContain("Development");
    expect(opened.menuName).toContain("2件");
    const rail = { x:1560-layout.width, y:0, width:layout.width };
    await page.screenshot({path:info.outputPath("01-views-new-posts.png"),clip:{...rail,height:390}});
    await page.keyboard.press("Escape");
    await wait(async()=>!!(await inspect())?.views&&!((await inspect())?.menu));
    await page.mouse.click(before.views!.x,before.views!.y);
    await wait(async()=>!!(await inspect())?.menu);
    const hit=(await inspect())!.menu!;
    await page.mouse.click(hit.x,hit.y);
    await wait(async()=>{const s=await inspect("",arrivals[1].id);return !!s&&!s.targetClipped&&s.targetPost&&s.gap!<=1&&s.marker&&s.badge===null;});
    const jumped=(await inspect())!;
    if (layout.mode==="twoRows") expect(jumped.rows[0]).toBe(initial.rows[0]);
    jumped.tops.slice(0,3).forEach((n,i)=>expect(Math.abs(n!-before.tops[i]!)).toBeLessThanOrEqual(1));
    expect(jumped.firstNewMarker).toBe(arrivals[0].id);
    expect(readWrites).toEqual([]);
    await page.screenshot({path:info.outputPath("02-target-latest-and-divider.png"),clip:{...rail,height:940}});

    // A clipped pane that is already at its latest edge must still surface an
    // arrival in Views; it must not be treated as seen just because it follows.
    await inspect("hideTarget");
    await expect.poll(async () => {
      const s = await inspect();
      return s && { targetClipped: s.targetClipped, atLatest: (s.gap ?? Infinity) <= 1, badge: s.badge };
    }).toMatchObject({ targetClipped: true, atLatest: true, badge: null });
    const hiddenLatest = make(3, 34, "New post in a clipped pane already at latest");
    posts[3].unshift(hiddenLatest);
    emit!(hiddenLatest);
    await expect.poll(async () => {
      const s = await inspect("", hiddenLatest.id);
      return s && { targetClipped: s.targetClipped, atLatest: (s.gap ?? Infinity) <= 1, targetPost: s.targetPost, badge: s.badge };
    }).toMatchObject({ targetClipped: true, atLatest: true, targetPost: true, badge: "1" });

    // Change the real extension setting rather than mutating content state.
    const opt=await ctx.newPage();
    await opt.goto("chrome-extension://"+new URL(worker.url()).host+"/options.html");
    await opt.getByTestId("options-nav-behavior").click();
    const toggle=opt.locator('input[aria-labelledby="pane-arrivals-label"]');
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await opt.getByTestId("options-save").click();
    await expect(opt.locator("#options-save-status")).toHaveAttribute("data-status-code","saved");
    await opt.reload();
    await opt.getByTestId("options-nav-behavior").click();
    await expect(toggle).not.toBeChecked();
    await opt.close();
    await page.bringToFront();
    await wait(async()=>{const s=await inspect();return !!s&&!s.marker&&s.badge===null;});
    const final=make(3,35,"Still received with new-post navigation disabled");
    posts[3].unshift(final);
    emit!(final);
    await wait(async()=>{const s=await inspect("",final.id);return !!s&&s.targetPost&&!s.marker&&s.badge===null;});
    expect(readWrites).toEqual([]);
  } finally {
    await ctx?.close();
    if(path.basename(profile).startsWith("deck-pane-arrivals-e2e-")&&path.dirname(profile)===os.tmpdir()){
      await fs.rm(profile,{recursive:true,force:true});
    }
    ws.close();
    srv.closeAllConnections();
    await new Promise<void>(resolve=>srv.close(()=>resolve()));
  }
});
