import { build } from "esbuild";
import { chromium, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
const ja = JSON.parse(await fs.readFile(new URL("../src/ui/locales/ja.json", import.meta.url), "utf8"));
import { waitForInstalledOptions } from "./extension-install";

const checkedAtLabel = ja.deck.connectionCheckedAt.split("{{time}}")[0].trim();

test("connection status stays legible without taking width while healthy", async ({page}, testInfo) => {
  const bundle=await build({stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
    import React from "react";
    import { createRoot } from "react-dom/client";
    import { I18nextProvider } from "react-i18next";
    import i18next from "i18next";
    import { ConnectionBadge } from "./src/ui/ConnectionBadge";
    import { railCssText } from "./src/ui/styles";
    import { getDeckThemePresetStyle } from "./src/ui/deckThemePresets";
    import ja from "./src/ui/locales/ja.json";
    import { extractMattermostThemeStyle } from "./src/ui/mattermostTheme";
    const params=new URLSearchParams(location.search);
    const theme=params.get("theme") || "mm-denim";
    const status=params.get("status") || "healthy";
    const greens={
      "deep-green":["#173f31","#f4fff9","#3cc184"],
      "pale-green":["#dff2e6","#1f392a","#268452"],
      "bright-green":["#7bcb61","#172b15","#85dc6d"]
    };
    const palette=greens[theme];
    if(palette) {
      for(const key of ["sidebar-bg","sidebar-header-bg","sidebar-teambar-bg"]) document.documentElement.style.setProperty("--"+key,palette[0]);
      document.documentElement.style.setProperty("--sidebar-text",palette[1]);
      document.documentElement.style.setProperty("--online-indicator",palette[2]);
    }
    const themeStyle=palette ? extractMattermostThemeStyle() : getDeckThemePresetStyle(theme);
    const compact=params.has("compact");
    const root=document.querySelector("main").attachShadow({mode:"open"});
    const css=document.createElement("style");css.textContent=railCssText;const mount=document.createElement("div");
    root.append(css,mount);
    i18next.init({lng:"ja",resources:{ja:{translation:ja}},initImmediate:false}).then(()=>{
      createRoot(mount).render(<I18nextProvider i18n={i18next}>
      <div className="deck-shell" data-theme="preset" style={{...themeStyle,width:compact?290:650,height:220}}>
        <header className={"deck-topbar deck-topbar--compact"+(compact?" deck-topbar--collapsed":"")}>
          <div className="deck-topbar-copy"><h1><span>Mattermost Deck</span></h1></div>
          <div className="deck-topbar-actions">
            <ConnectionBadge health={{status:status==="pending"?"healthy":status,checkedAt:status==="pending"?null:Date.parse("2026-12-06T06:50:00Z")}}
              modeLabel="Polling" compact={compact} themeStyle={themeStyle}/>
            <button type="button" className="deck-button deck-button--secondary deck-topbar-button deck-settings-button">Settings</button>
          </div>
        </header>
      </div></I18nextProvider>);
    });`},bundle:true,write:false,format:"iife",logLevel:"silent"});
  await page.route("http://127.0.0.1:8089/**",route=>route.fulfill(route.request().url().endsWith("test.js")
    ? {contentType:"text/javascript",body:bundle.outputFiles[0].text}
    : {contentType:"text/html",body:'<meta charset="utf-8"><main></main><script src="/test.js"></script>'}));
  await page.goto("http://127.0.0.1:8089/?theme=mm-denim");
  const good=page.getByRole("button",{name:ja.deck.connectionHealthy});
  const tip=page.getByRole("tooltip");
  await expect(good).toHaveText("");
  await expect(good.locator("svg")).toHaveCount(1); await expect(good.locator("svg")).toHaveCSS("width","22px"); await expect(good.locator("svg circle")).toHaveCount(0); await expect(good).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
  expect((await good.boundingBox())!.width).toBeLessThanOrEqual(36);
  await good.hover();
  await expect(tip).toContainText("Polling");
  await expect(tip).toContainText(checkedAtLabel);
  await page.mouse.move(760,360);
  await expect(tip).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(good).toBeFocused();
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(good).toBeFocused();
  // A click toggles details, including after a keyboard dismissal.
  await good.click();
  await expect(tip).toBeVisible();
  await good.click();
  await expect(tip).toHaveCount(0);
  for (const [status,label,theme] of [["degraded",ja.deck.connectionDegraded,"mm-quartz"],["error",ja.deck.connectionError,"mm-onyx"]]) {
    await page.goto(`http://127.0.0.1:8089/?compact&status=${status}&theme=${theme}`);
    const badge=page.getByRole("button",{name:label});
    await expect(badge).toHaveText(label);
    await expect(badge.locator(".deck-health-status-icon--"+status)).toBeVisible();
    const bounds=(await badge.boundingBox())!;
    expect(bounds.width).toBeLessThanOrEqual(104);
    await expect(page.getByRole("button",{name:"Settings"})).toBeVisible();
    await page.screenshot({path:testInfo.outputPath("connection-"+status+".png"),clip:{x:8,y:8,width:290,height:80}});
  }
  for (const theme of ["mm-onyx", "community-catppuccin", "deep-green", "pale-green", "bright-green"]) {
    await page.mouse.move(760,360);
    await page.goto(`http://127.0.0.1:8089/?theme=${theme}`);
    await expect(good).toBeVisible();
    const contrast = () => good.evaluate(button => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d")!;
      const paint = (color: string) => { ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); };
      const luminance = () => Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)
        .reduce((sum, channel, i) => {
          const v = channel / 255;
          return sum + (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i];
        }, 0);
      paint(getComputedStyle(button.closest("header")!).backgroundColor);
      paint(getComputedStyle(button).backgroundColor);
      const bg = luminance();
      paint(getComputedStyle(button.querySelector("svg")!).stroke);
      const fg = luminance();
      return (Math.max(bg, fg) + .05) / (Math.min(bg, fg) + .05);
    });
    const resting = await contrast();
    await good.hover();
    const hover = await contrast();
    await page.mouse.move(760,360);
    await page.keyboard.press("Tab");
    await expect(good).toBeFocused();
    const focus = await contrast();
    expect(Math.min(resting, hover, focus), `${theme}: normal / hover / focus = ${[resting, hover, focus]}`).toBeGreaterThanOrEqual(3);
  }
  await page.goto("http://127.0.0.1:8089/?status=pending");
  const pending=page.getByRole("button",{name:ja.deck.connectionPending});
  await pending.hover();
  await expect(tip).not.toContainText(checkedAtLabel);
});

test("healthy status is a single icon in the installed Deck", async ({},testInfo) => {
  test.setTimeout(140_000);
  const baseUrl=process.env.MATTERMOST_BASE_URL??"http://127.0.0.1:8066";
  const state=JSON.parse(await fs.readFile(process.env.MM95_STATE_FILE??"e2e/mm95-state.json","utf8")) as {memberUser:{username:string,password:string}};
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),"deck-connection-fixture-"));
  const extension=path.resolve("dist");
  const context=await chromium.launchPersistentContext(directory,{channel:"chromium",headless:true,viewport:{width:1440,height:900},args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
  try {
    const worker=context.serviceWorkers()[0]??await context.waitForEvent("serviceworker");
    await waitForInstalledOptions(context,worker);
    await worker.evaluate(url=>chrome.storage.local.set({"mattermostDeck.serverUrl.v1":url,"mattermostDeck.language.v1":"ja"}),baseUrl);
    const page=await context.newPage();
    await page.goto(baseUrl+"/landing#/login");
    const login=page.locator('input[name="loginId"]');
    const browser=page.getByText("View in Browser");
    await expect(login.or(browser).first()).toBeVisible({timeout:20_000});
    if(await browser.isVisible()) await browser.click();
    await login.fill(state.memberUser.username);
    await page.locator('input[name="password-input"]').fill(state.memberUser.password);
    await page.getByRole("button",{name:/log in/i}).click();
    await page.waitForURL(/channels|messages/,{timeout:30_000});
    const read=()=> worker.evaluate(async url=>{
      const tab=(await chrome.tabs.query({})).find(t=>t.url===url);
      if(tab?.id===undefined)return null;
      const [value]=await chrome.scripting.executeScript({target:{tabId:tab.id},injectImmediately:true,func:()=>{
        const root=document.getElementById("mattermost-deck-root");
        if(!root)return null;
        const dom=chrome as typeof chrome & {dom:{openOrClosedShadowRoot:(el:Element)=>ShadowRoot|null}};
        const shadow=dom.dom.openOrClosedShadowRoot(root);
        const badge=shadow?.querySelector("button.deck-status-badge--healthy");
        if(!badge)return null;
        const box=badge.getBoundingClientRect();
        const x=box.x+box.width/2,y=box.y+box.height/2;
        const atPointer=shadow?.elementFromPoint(x,y);
        return {hit:Boolean(atPointer&&badge.contains(atPointer)),label:badge.getAttribute("aria-label"),text:badge.textContent,size:box.width,count:badge.querySelectorAll("svg").length,
          iconWidth:badge.querySelector("svg")?.getBoundingClientRect().width, background:getComputedStyle(badge).backgroundColor, x:box.x+box.width/2,y:box.y+box.height/2,tip:shadow?.querySelector(".deck-connection-tooltip")?.textContent};
      }});
      return value.result;
    },page.url());
    await expect.poll(read,{timeout:30_000}).toMatchObject({label:ja.deck.connectionHealthy,text:"",size:36,count:1,iconWidth:22,background:"rgba(0, 0, 0, 0)"});
    const confirm = page.locator("#confirmModal:visible");
    // Native modal dialogs intentionally take priority over the Deck header.
    // Dismiss only the known status prompt that the shared synthetic account can get.
    const waitBadgeClickable = async () => {
      if (await confirm.count()) {
        const title = (await confirm.locator("#confirmModalLabel, #genericModalLabel").first().textContent() ?? "").trim();
        console.log("NATIVE_BADGE_MODAL", JSON.stringify({title}));
        expect(title).toMatch(/status is (?:set to )?["“]?offline["”]?/i);
        await confirm.locator("#cancelModalButton").click();
        await expect(confirm).toHaveCount(0);
      }
      return (await read())?.hit ?? false;
    };
    await expect.poll(waitBadgeClickable,{timeout:15000}).toBe(true);
    await page.screenshot({path:testInfo.outputPath("deck-connection-healthy.png"),clip:{x:720,y:0,width:720,height:200}});
    await expect.poll(waitBadgeClickable,{timeout:15000}).toBe(true);
    const pos=await read();
    await page.mouse.move(pos!.x,pos!.y);
    await expect.poll(async()=> (await read())?.tip,{timeout:15_000}).toContain(checkedAtLabel);
    await page.screenshot({path:testInfo.outputPath("deck-connection-detail.png"),clip:{x:720,y:0,width:720,height:210}});
  } finally {
    await context.close(); await fs.rm(directory,{recursive:true,force:true});
  }
});
