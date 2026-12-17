import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

const layouts = [
  { mode: "twoRows", postStyle: "compact", width: 760, newestAtBottom: false },
  { mode: "twoRows", postStyle: "mattermost", width: 420, newestAtBottom: true },
  { mode: "row", postStyle: "mattermost", width: 420, newestAtBottom: true },
  { mode: "row", postStyle: "standard", width: 760, newestAtBottom: false },
  { mode: "twoRows", postStyle: "mattermost", width: 420, newestAtBottom: true, muteOnly: true },
] as const;
for (const layout of layouts) test(layout.postStyle === "compact" ? "compact resize preserves an active reader and shows live arrivals" :
  "muteOnly" in layout ? "temporary pane mute hides Deck notices only, including after expiry" : `${layout.mode} / ${layout.postStyle}: Views reveals a hidden pane and jumps to latest without marking read`, async ({}, info) => {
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
  // Keep enough scrollable history to exercise >100px of movement even with a shorter header.
  const historyCount = layout.mode === "row" && layout.postStyle === "mattermost" ? 40 : 32;
  const posts = channels.map((_, i) =>
    Array.from({ length: historyCount }, (_, j) => make(i, j, names[i] + " history " + j +
      (layout.postStyle === "compact" ? " sample text for a test message that should wrap when narrow. More details to distinguish heights." : ""))).reverse());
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
  const ext=path.resolve(process.env.MM_DECK_EXTENSION_PATH ?? "dist");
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
      ...(layout.postStyle === "compact" ? { "mattermostDeck.autoFitPaneWidths.v1": true } : {}),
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
        if (op === "scrollToMuteControls") pane(3)?.querySelector("[data-pane-arrival-mute]")
          ?.scrollIntoView({ block: "center", inline: "nearest" });
        if (op === "expireMuteAsAfterWake") {
          const original = Date.now;
          Date.now = () => original() + 16 * 60_000;
          try { document.dispatchEvent(new Event("visibilitychange")); } finally { Date.now = original; }
        }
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
        const targetSettings = pane(3)?.querySelector("[data-pane-settings-toggle]");
        const mute15 = pane(3)?.querySelector('[data-pane-arrival-mute-minutes="15"]');
        const mute30 = pane(3)?.querySelector('[data-pane-arrival-mute-minutes="30"]');
        const unmute = pane(3)?.querySelector("[data-pane-arrival-mute-release]");
        const muteLabel = pane(3)?.querySelector("[data-pane-arrival-muted-until]");
        const jumpLatest = pane(3)?.querySelector(".deck-new-posts-button");
        return {
          resize: layout.postStyle === "compact" && firstViewport ? (() => {
            const rect = firstViewport.getBoundingClientRect();
            const anchor = [...firstViewport.querySelectorAll<HTMLElement>("[data-deck-post-id]")].find(el =>
              el.getBoundingClientRect().top >= rect.top && el.getBoundingClientRect().bottom <= rect.bottom);
            const items = [...root.querySelectorAll<HTMLElement>(".deck-virtual-list--compact [data-known-size]")];
            return {
              handle: pos(root.querySelector(".deck-resizer")), width: pane(0)?.getBoundingClientRect().width,
              anchor: anchor?.dataset.deckPostId, offset: anchor ? Math.round(anchor.getBoundingClientRect().top - rect.top) : null,
              scrollTop: firstViewport.scrollTop, scrollHeight: firstViewport.scrollHeight,
              active: !!root.querySelector(".deck-resizer--active") || host!.hasAttribute("data-deck-viewport-resizing"),
              settled: items.length > 8 && items.every(el => Math.round(el.getBoundingClientRect().height) === Number(el.dataset.knownSize)),
            };
          })() : null,
          targetSettings: targetClipped ? null : pos(targetSettings),
          mute15: pos(mute15), mute30: pos(mute30), unmute: pos(unmute),
          muteUntil: muteLabel?.getAttribute("datetime") ?? null,
          muteIcon: !!targetSettings?.querySelector("[data-pane-arrival-muted]"),
          muteA11y: targetSettings?.getAttribute("aria-description") ?? "",
          focusedRelease: Boolean(unmute && root.activeElement === unmute),
          floatingNotice: Boolean(pane(3)?.querySelector(".deck-list-floating-action--notice")),
          jumpLatest: pos(jumpLatest),
          jumpBadge: jumpLatest?.getAttribute("data-new-post-count") ?? null,
          menuPanes: Array.from(root.querySelectorAll("[data-deck-arrival-pane]"), node => node.getAttribute("data-deck-arrival-pane")),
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

    if (layout.postStyle === "compact") {
      // The mounted rows can match their known sizes while the virtual list is
      // still replacing its initial height estimates. Establish the reading
      // position after that work, independently of the resize under test.
      let geometry = "", quietSince = 0;
      await expect.poll(async () => {
        const r = (await inspect())?.resize;
        if (!r?.settled || r.active || !r.anchor) { geometry = ""; return false; }
        const next = JSON.stringify([r.width, r.scrollHeight, r.scrollTop, r.anchor, r.offset]);
        if (next !== geometry) { geometry = next; quietSince = Date.now(); }
        return Date.now() - quietSince >= 700;
      }, { timeout: 12_000, intervals: [80, 120], message: "Initial reader geometry settles before resizing" }).toBe(true);
      const before = (await inspect())!.resize!;
      expect(before.anchor).toBeTruthy();
      const handle = before.handle!;
      await page.mouse.move(handle.x, handle.y);
      await page.mouse.down();
      await page.mouse.move(handle.x + 210, handle.y, { steps: 12 });
      const post = make(3, 46, "A fresh message at the newest edge while the rail is held. Here are more details about the release.");
      posts[3].unshift(post);
      emit!(post);
      await expect.poll(async () => inspect("", post.id)).toMatchObject({ targetPost: true, gap: 0, resize: { active: true } });
      const held = (await inspect())!;
      expect(held.firstGap).toBeGreaterThan(100);
      expect(held.resize!.width!).toBeLessThan(before.width! - 65);
      await page.mouse.move(handle.x, handle.y, { steps: 12 });
      await page.mouse.up();
      for (const width of [1040, 1560, 1120]) await page.setViewportSize({ width, height: 940 });
      await expect.poll(async () => (await inspect())?.resize).toMatchObject({ active: false, settled: true });
      await page.setViewportSize({ width: 1560, height: 940 });
      await expect.poll(async () => inspect("", post.id)).toMatchObject({
        targetPost: true, gap: 0, resize: { width: before.width, anchor: before.anchor, active: false, settled: true },
      });
      expect(Math.abs((await inspect())!.resize!.offset! - before.offset!)).toBeLessThanOrEqual(2);
      expect(readWrites).toEqual([]);
      return;
    }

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
    // The first wheel reveals unmeasured virtual rows. The real scroll range can
    // shrink after measurement, so one wheel is not a fixed distance from latest.
    // Require actual progress on each wheel and the original history distance.
    const historyGap = async () => (await inspect())?.gap ?? 0;
    const deadline = performance.now() + 5_000;
    let gap = await historyGap();
    for (let step = 0; step < 3 && gap <= 100; step++) {
      const previous = gap;
      await page.mouse.wheel(0, historyWheel);
      await expect.poll(historyGap, { timeout: Math.max(1, deadline - performance.now()) }).toBeGreaterThan(previous);
      gap = await historyGap();
    }
    await expect.poll(historyGap, { timeout: Math.max(1, deadline - performance.now()) }).toBeGreaterThan(100);
    await inspect("hideTarget");
    await expect.poll(async () => {
      const s = await inspect();
      return s && { targetClipped: s.targetClipped, inHistory: (s.gap ?? 0) > 100, badge: s.badge };
    }).toMatchObject({ targetClipped: true, inHistory: true, badge: null });

    if ("muteOnly" in layout) {
      const clickPoint = async (point: { x: number; y: number } | null | undefined) => {
        expect(point).toBeTruthy();
        await page.mouse.click(point!.x, point!.y);
      };
      const openTargetSettings = async () => {
        await inspect("showTarget");
        await wait(async () => !!(await inspect())?.targetSettings);
        await clickPoint((await inspect())?.targetSettings);
        await wait(async () => {
          const s = await inspect("scrollToMuteControls");
          return Boolean(s?.mute30 || s?.unmute);
        });
      };
      await openTargetSettings();
      const activatedAt = Date.now();
      await clickPoint((await inspect())?.mute30);
      await expect.poll(() => inspect()).toMatchObject({ muteIcon: true, focusedRelease: true });
      const mute = (await inspect())!;
      const until = Date.parse(mute.muteUntil!);
      expect(until - activatedAt).toBeGreaterThanOrEqual(30 * 60_000 - 1_000);
      expect(until - activatedAt).toBeLessThan(30 * 60_000 + 5_000);
      expect(mute.muteA11y).toContain("まで新着のお知らせを停止中");
      await page.screenshot({ path: info.outputPath("01-muted-pane-controls.png"), clip: { x: 1560 - layout.width, y: 0, width: layout.width, height: 940 } });
      await page.keyboard.press("Escape");
      await inspect("hideTarget");
      await expect.poll(() => inspect()).toMatchObject({ targetClipped: true, muteIcon: true, badge: null });
      const muted = make(3, historyCount, "A hidden muted pane still receives posts");
      const other = make(0, historyCount, "A different pane still shows its notice");
      for (const [index, post] of [[3, muted], [0, other]] as const) { posts[index].unshift(post); emit!(post); }
      await expect.poll(() => inspect()).toMatchObject({ badge: "1", floatingNotice: false, jumpBadge: "0" });
      await clickPoint((await inspect())?.views);
      await expect.poll(() => inspect()).toMatchObject({ menuPanes: ["pane0"] });
      await page.keyboard.press("Escape");
      await inspect("showTarget");
      await wait(async () => !!(await inspect())?.targetPoint);
      await clickPoint((await inspect())?.jumpLatest);
      await expect.poll(() => inspect("", muted.id)).toMatchObject({ targetPost: true, floatingNotice: false, badge: "1" });
      expect(readWrites).toEqual([]);

      // Release early and ensure the muted post does not reappear as a notice.
      await openTargetSettings();
      await clickPoint((await inspect())?.unmute);
      await expect.poll(() => inspect()).toMatchObject({ muteIcon: false, muteUntil: null, badge: "1" });
      await page.keyboard.press("Escape");
      await inspect("hideTarget");
      const newAfterRelease = make(3, historyCount + 1, "A new post can notify again after release");
      posts[3].unshift(newAfterRelease); emit!(newAfterRelease);
      await expect.poll(() => inspect("", newAfterRelease.id)).toMatchObject({ targetPost: true, badge: "2" });

      // Simulate the extension world waking beyond its wall-clock deadline.
      // No realtime or REST traffic is intercepted by the clock change.
      await openTargetSettings();
      await clickPoint((await inspect())?.mute15);
      await expect.poll(() => inspect()).toMatchObject({ muteIcon: true, badge: "1" });
      await inspect("expireMuteAsAfterWake");
      await expect.poll(() => inspect()).toMatchObject({ muteIcon: false, muteUntil: null, badge: "1" });
      expect(readWrites).toEqual([]);
      return;
    }

    const initial=(await inspect())!;
    const arrivals=[make(3,historyCount,"First incoming test post"),make(3,historyCount + 1,"Latest incoming test post")];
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
    const hiddenLatest = make(3, historyCount + 2, "New post in a clipped pane already at latest");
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
    const final=make(3,historyCount + 3,"Still received with new-post navigation disabled");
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
