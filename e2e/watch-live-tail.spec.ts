import { chromium, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";

for (const { reversed, mode } of [
  { reversed: false, mode: "channelWatch" },
  { reversed: true, mode: "dmWatch" },
]) {
  test(`${mode}: keep reading position by default, opt in to always follow`, async ({}, info) => {
    test.setTimeout(75_000);
    const user = { id: "u".repeat(26), username: "tester" };
    const author = { id: "a".repeat(26), username: "author" };
    const team = { id: "t".repeat(26), name: "testteam", display_name: "Test workspace" };
    const channel = { id: "c".repeat(26), team_id: team.id, name: "town-square", display_name: "Town Square", type: "O" };
    const target = mode === "dmWatch"
      ? { ...channel, id: "d".repeat(26), team_id: "", name: `${author.id}__${user.id}`, display_name: "", type: "D" }
      : channel;
    const now = Date.now();
    const makePost = (i: number, message: string) => ({
      id: `p${String(i).padStart(25, "0")}`, channel_id: target.id, user_id: author.id,
      create_at: now + i * 1000, update_at: now + i * 1000, message,
    });
    let live = Array.from({ length: 40 }, (_, i) => makePost(i, `Earlier post ${i} with enough text to be a visible row.`)).reverse();
    let postRequests = 0;
    const fixture = createServer((req,res) => {
      const request = new URL(req.url ?? "/", "http://localhost");
      const p = request.pathname;
      if (!p.startsWith("/api/v4/")) {
        res.setHeader("Content-Type","text/html");
        res.end('<!doctype html><html lang="en"><body class="app__body"><main id="root" class="app__content"><h1>Test workspace</h1></main></body></html>');
        return;
      }
      let result: unknown = [];
      if (p === "/api/v4/users/me") result = user;
      else if (p === "/api/v4/users/ids") result = [user, author];
      else if (p === "/api/v4/users/me/teams") result = [team];
      else if (p === "/api/v4/system/ping") result = { status: "OK" };
      else if (p === `/api/v4/channels/${target.id}/posts`) {
        postRequests++;
        const rows = Number(request.searchParams.get("page") ?? 0) > 0 ? [] : live;
        result = { order: rows.map(post => post.id), posts: Object.fromEntries(rows.map(post => [post.id, post])) };
      } else if (p.endsWith("/channels/name/town-square")) result = channel;
      else if (p.endsWith("/channels/ids")) result = [channel, target];
      else if (p.endsWith("/users/me/channels")) result = [target];
      else if (p.endsWith("/channels")) result = [channel];
      else if (p.endsWith("/channels/" + channel.id)) result = channel;
      else if (p.endsWith("/channels/" + target.id)) result = target;
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify(result));
    });
    await new Promise<void>(resolve => fixture.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(fixture.address() as { port: number }).port}`;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "deck-watch-follow-"));
    const extension = path.resolve("dist");
    const context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true,
      viewport: { width: 1560, height: 840 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const options = await waitForInstalledOptions(context, worker);
      await worker.evaluate(({ origin, reversed, mode, team, target }) => chrome.storage.local.set({
        "mattermostDeck.serverUrl.v1": origin,
        "mattermostDeck.language.v1": "en",
        "mattermostDeck.postDisplayStyle.v1": "standard",
        "mattermostDeck.reversedPostOrder.v1": String(reversed),
        "mattermostDeck.theme.v1": "mm-denim",
        "mattermostDeck.pollingIntervalSeconds.v1": "15",
        "mattermostDeck.layout.v1": [{ id: "watch", type: mode, teamId: team.id, channelId: target.id, width: 410 }],
      }), {origin, reversed, mode, team, target});
      const page = await context.newPage();
      await page.goto(`${origin}/testteam/channels/town-square`);
      await page.bringToFront();
      const inspect = (command = "read", anchor = "") => worker.evaluate(async ({ origin, reversed, command, anchor }) => {
        const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
        if (tab?.id === undefined) return null;
        const [{ result }] = await chrome.scripting.executeScript({
          target: {tabId: tab.id}, args: [reversed, command, anchor], func: (reversed, command, anchor) => {
            const host = document.getElementById("mattermost-deck-root");
            const root = host && chrome.dom.openOrClosedShadowRoot(host);
            const pane = root?.querySelector<HTMLElement>('[data-pane-id="watch"]');
            const viewport = pane?.querySelector<HTMLDivElement>(".deck-list-viewport");
            if (!pane || !viewport) return null;
            const toggle = pane.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]");
            if (command === "jump") pane.querySelector<HTMLButtonElement>(".deck-list-floating-action--notice .deck-new-posts-button")?.click();
            const v = viewport.getBoundingClientRect(), b = pane.getBoundingClientRect();
            const visible = Array.from(viewport.querySelectorAll<HTMLElement>("[data-deck-post-id]"))
              .find(e => anchor ? e.dataset.deckPostId === anchor : e.getBoundingClientRect().top >= v.top + 48 && e.getBoundingClientRect().bottom <= v.bottom - 48);
            const notice = pane.querySelector<HTMLElement>(".deck-list-floating-action--notice");
            return { text: viewport.textContent ?? "", hasOverflow: viewport.scrollHeight > viewport.clientHeight + 800,
              near: (reversed ? viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop : viewport.scrollTop) < 24,
              added: Number(notice?.querySelector("button")?.getAttribute("data-new-post-count") ?? 0),
              pos: visible ? { id: visible.dataset.deckPostId!, y: visible.getBoundingClientRect().top - v.top } : null,
              controls: toggle?.getAttribute("aria-expanded"),
              hit: (() => { const node = root?.elementFromPoint((v.left+v.right)/2, (v.top+v.bottom)/2); return { within: !!node && viewport.contains(node), node: node?.className, settings: !!node?.closest(".deck-pane-settings") }; })(),
              scroll: { top: viewport.scrollTop, height: viewport.scrollHeight, client: viewport.clientHeight },
              wheelPoint: { x: (v.left + v.right) / 2, y: (v.top + v.bottom) / 2 },
              clip: { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) },
            };
          },
        });
        return result;
      }, { origin, reversed, command, anchor });
      await expect.poll(async () => (await inspect())?.hasOverflow).toBe(true);
      // Reader scroll is exercised with the separate settings popover closed.
      await expect.poll(async () => (await inspect())?.controls).toBe("false");
      const scrollToHistory = async () => {
        await expect.poll(async () => (await inspect())?.near).toBe(true);
        // The real wheel must hit the timeline, not the settings sheet or a
        // transient overlay while the pane settles after an options change.
        await expect.poll(async () => (await inspect())?.hit.within).toBe(true);
        const { wheelPoint } = (await inspect())!;
        await page.mouse.move(wheelPoint.x, wheelPoint.y);
        await page.mouse.wheel(0, reversed ? -430 : 430);
        await expect.poll(async () => {
          const state = await inspect();
          return state && !state.near ? "reading" : JSON.stringify(state?.scroll);
        }).toBe("reading");
      };
      await scrollToHistory();
      // Let Virtuoso measure the scroll window before recording its anchor.
      // For the channel case also outwait the former eight-second cutoff.
      await page.waitForTimeout(reversed ? 300 : 8200);
      const before = (await inspect())!.pos!;
      expect(before).not.toBeNull();
      live = [makePost(40, "A new post while reading"), ...live];
      await expect.poll(async () => (await inspect())?.added, { timeout: 22_000 }).toBe(1);
      await expect.poll(async () => {
        const current = (await inspect("read", before.id))?.pos;
        return current ? Math.abs(current.y - before.y) : Infinity;
      }).toBeLessThan(5);
      await page.screenshot({path: info.outputPath(`${mode}-new-posts.png`), clip:(await inspect())!.clip});
      const beforeJumpRequests = postRequests;
      await inspect("jump");
      await expect.poll(async () => (await inspect())?.text).toContain("A new post while reading");
      expect(postRequests).toBe(beforeJumpRequests);
      await expect.poll(async () => (await inspect())?.near).toBe(true);
      expect((await inspect())?.added).toBe(0);

      await options.reload();
      await options.getByTestId("options-nav-behavior").click();
      const setting = options.locator('button[aria-labelledby="new-post-scroll-label"]');
      await expect(setting).toContainText("Keep reading position (default)");
      await setting.click();
      await options.getByRole("option", { name: "Always go to the latest" }).click();
      await options.getByTestId("options-save").click();
      await expect.poll(() => worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null))
        .some(([key, value]) => key.startsWith("mattermostDeck.alwaysFollowNewPosts.v1") && value === "true"))).toBe(true);
      await page.bringToFront();
      await scrollToHistory();
      live = [makePost(41, "A new auto-followed post"), ...live];
      await expect.poll(async () => (await inspect())?.text, { timeout: 22_000 }).toContain("A new auto-followed post");
      await expect.poll(async () => (await inspect())?.near).toBe(true);
      expect((await inspect())?.added).toBe(0);
      await options.reload();
      await options.getByTestId("options-nav-behavior").click();
      await expect(setting).toContainText("Always go to the latest");
      if (!reversed) {
        await options.getByTestId("options-nav-appearance").click();
        await options.getByTestId("appearance-post-details").locator("summary").click();
        const presentation = options.getByRole("radiogroup", { name: "Post display", exact: true });
        await expect(presentation.getByRole("radio", {name:"Cards", exact: true})).toBeChecked();
        const ordering = options.locator('button[aria-labelledby="reversed-post-order-label"]');
        await expect(ordering).toContainText("Newest at the top");
        await presentation.getByRole("radio", {name:"Mattermost-style", exact: true}).check();
        await expect(ordering).toContainText("Newest at the bottom");
        await expect(ordering).toBeDisabled();
        const appearanceFooter = options.getByTestId("options-save-footer");
        await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
        await expect.poll(() => worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null))
          .some(([key, value]) => key.startsWith("mattermostDeck.postDisplayStyle.v1") && value === "mattermost"))).toBe(true);
        await page.bringToFront();
        const view = () => worker.evaluate(async (origin) => {
          const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
          if (tab?.id === undefined) return null;
          const [{result}] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
            const host=document.getElementById("mattermost-deck-root");
            const root=host&&chrome.dom.openOrClosedShadowRoot(host);
            const list=root?.querySelector(".deck-list-viewport");
            const box=list?.querySelector(".deck-card--post");
            if(!list || !box) return null;
            const rows=Array.from(list.querySelectorAll<HTMLElement>("[data-deck-post-id]"))
              .map(r=>r.dataset.deckPostId);
            return {mode:root?.querySelector(".deck-shell")?.getAttribute("data-post-style"),
              bottom:list.scrollHeight-list.clientHeight-list.scrollTop < 24,
              top:list.scrollTop < 24,
              first:rows[0], last:rows[rows.length-1], radius:getComputedStyle(box).borderRadius,
              background:getComputedStyle(box).backgroundColor };
          }});
          return result;
        },origin);
        const newestId=live[0].id;
        await expect.poll(view).toMatchObject({mode:"mattermost",bottom:true,last:newestId,radius:"0px",background:"rgba(0, 0, 0, 0)"});
        await page.screenshot({path:info.outputPath("mattermost-style-posts.png"),clip:(await inspect())!.clip});
        // Two timelines at different widths can cross the scrollbar threshold
        // independently. Their latest edge must settle on every layout resize.
        await worker.evaluate(({team,target}) => chrome.storage.local.set({
          "mattermostDeck.layout.v1": [
            {id:"watch",type:"channelWatch",teamId:team.id,channelId:target.id,width:410,row:0},
            {id:"watch-2",type:"channelWatch",teamId:team.id,channelId:target.id,width:320,row:1},
          ],
          "mattermostDeck.layoutMode.v1":"twoRows",
        }),{team,target});
        await page.reload();
        await page.bringToFront();
        const twoRowsAtLatest = () => worker.evaluate(async (origin) => {
          const tab = (await chrome.tabs.query({})).find(t => t.url?.startsWith(origin));
          if(tab?.id===undefined)return null;
          const [{result}] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
            const host=document.getElementById("mattermost-deck-root"), root=host&&chrome.dom.openOrClosedShadowRoot(host);
            const lists=Array.from(root?.querySelectorAll<HTMLElement>(".deck-columns--two-rows .deck-list-viewport")??[]);
            if(lists.length!==2) return null;
            return lists.map(v=>{
              const list=v.querySelector<HTMLElement>(".deck-virtual-list");
              const row=list?.querySelector<HTMLElement>("[data-item-index]:last-child");
              const latest=row?.querySelector<HTMLElement>("[data-deck-post-id]");
              if(!list || !row || !latest)return null;
              const viewportBox=v.getBoundingClientRect(), listBox=list.getBoundingClientRect(), rowBox=row.getBoundingClientRect();
              // Chromium can add one CSS pixel of scrollable descendant overflow
              // to fractional Virtuoso rows, outside the actual list border box.
              // Check the native scroll limit and the row-to-list alignment independently.
              const listOverflow=list.scrollHeight-list.offsetHeight;
              const rowOverflow=row.scrollHeight-row.offsetHeight;
              const viewportGap=Math.round(viewportBox.bottom-listBox.bottom);
              // At native maximum scroll, clientHeight rounds a fractional
              // viewport up by at most half a CSS pixel. Absolute rounding can
              // cross a pixel boundary when the viewport itself starts at .5px.
              // Accept only that exact native edge and only within the native
              // row's unpainted padding. Its text and controls must still fit.
              const card = latest.querySelector(".deck-card--post");
              const style = card && getComputedStyle(card);
              const rounding = rowBox.bottom - viewportBox.bottom;
              const roundedEdge = rowBox.bottom === viewportBox.top + v.clientHeight
                && rounding > 0 && rounding <= 0.5
                && style?.borderBottomColor === "rgba(0, 0, 0, 0)"
                && style.backgroundColor === "rgba(0, 0, 0, 0)"
                && card!.getBoundingClientRect().bottom - parseFloat(style.paddingBottom) <= viewportBox.bottom;
              const controlsVisible = Array.from(latest.querySelectorAll("button, a, [role=button]")).every(control =>
                Array.from(control.getClientRects()).every(box => box.top >= viewportBox.top && box.bottom <= viewportBox.bottom));
              const text = document.createTreeWalker(latest, NodeFilter.SHOW_TEXT);
              const range = document.createRange();
              let messageVisible = false;
              for (let node = text.nextNode(); node; node = text.nextNode()) {
                if (node.textContent !== "A new auto-followed post") continue;
                range.selectNodeContents(node);
                const ink = range.getBoundingClientRect();
                messageVisible = ink.width > 0 && ink.height > 0 && ink.top >= viewportBox.top && ink.bottom <= viewportBox.bottom;
                break;
              }
              return {
                scrollGap:Math.round(v.scrollHeight-v.clientHeight-v.scrollTop),
                postGap:Math.round(listBox.bottom-rowBox.bottom),
                newest:latest.dataset.deckPostId,
                fullyVisible:messageVisible && controlsVisible && rowBox.top>=viewportBox.top && (rowBox.bottom<=viewportBox.bottom || roundedEdge),
                overflowAccountedFor:viewportGap===listOverflow && listOverflow>=0 && listOverflow<=Math.min(1,rowOverflow),
              };
            });
          }});
          return result;
        },origin);
        for(const height of [1040,760,960,660,840]){
          await page.setViewportSize({width:1560,height});
          const atLatest={scrollGap:0,postGap:0,newest:newestId,fullyVisible:true,overflowAccountedFor:true};
          const expected=[atLatest,atLatest];
          await expect.poll(twoRowsAtLatest,{timeout:10_000}).toEqual(expected);
          await page.waitForTimeout(350);
          expect(await twoRowsAtLatest()).toEqual(expected);
        }
        await worker.evaluate(() => chrome.storage.local.set({"mattermostDeck.layoutMode.v1":"row"}));
        await page.reload();
        await options.reload();
        await options.getByTestId("options-nav-appearance").click();
        await options.getByTestId("appearance-post-details").locator("summary").click();
        await expect(presentation.getByRole("radio", { name: "Mattermost-style", exact: true })).toBeChecked();
        await presentation.getByRole("radio", { name: "Cards", exact: true }).check();
        await expect(ordering).toContainText("Newest at the top");
        await expect(ordering).toBeEnabled();
        await expect(appearanceFooter).toHaveAttribute("data-state", "saved");
        await page.bringToFront();
        await expect.poll(view).toMatchObject({mode:"standard",top:true,first:newestId});
      }
    } finally {
      await context.close();
      await new Promise<void>(resolve => { fixture.close(() => resolve()); fixture.closeAllConnections(); });
      await fs.rm(profile, {recursive:true, force:true});
    }
  });
}
