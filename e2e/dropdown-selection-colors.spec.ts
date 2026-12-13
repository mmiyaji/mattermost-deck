import { build } from "esbuild";
import { chromium, expect, test, type Locator, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DECK_THEME_PRESET_IDS } from "../src/ui/deckThemePresets";
import { waitForInstalledOptions } from "./extension-install";

async function inspect(row: Locator) {
  return row.evaluate(el => {
    const ctx = document.createElement("canvas").getContext("2d", {willReadFrequently:true})!;
    const rgba = (color: string) => {
      ctx.clearRect(0,0,1,1);
      ctx.fillStyle = color; ctx.fillRect(0,0,1,1);
      return Array.from(ctx.getImageData(0,0,1,1).data);
    };
    const blend = (a: number[], b: number[]) => {
      const alpha = a[3] / 255;
      return b.map((v,i) => i < 3 ? a[i]*alpha + v*(1-alpha) : 255);
    };
    const lum = (rgb: number[]) => [.2126,.7152,.0722].reduce((sum,w,i) => {
      const v=rgb[i]/255;
      return sum+w*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },0);
    const ratio = (a: number[], b: number[]) => {
      const x=lum(a),y=lum(b);
      return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
    };
    const styles = getComputedStyle(el);
    const backgrounds: number[][]=[];
    for (let n: Element | null=el; n; n=n.parentElement) backgrounds.unshift(rgba(getComputedStyle(n).backgroundColor));
    const bg=backgrounds.reduce((under,over)=>blend(over,under),[255,255,255,255]);
    const fg=blend(rgba(styles.color),bg);
    const mark=el.querySelector(".mm-custom-select-option-check");
    return {
      text: ratio(fg,bg),
      ring: styles.outlineStyle === "solid" && parseFloat(styles.outlineWidth) >= 2 ? ratio(blend(rgba(styles.outlineColor),bg),bg) : 0,
      mark: mark && getComputedStyle(mark).visibility === "visible",
      weight: Number(styles.fontWeight),
      rgb: bg.slice(0,3).map(Math.round),
      background: styles.backgroundColor
    };
  });
}

async function checkMenu(page: Page, trigger: Locator, evidence?: string) {
  await trigger.click();
  const list=page.getByRole("listbox");
  const search=page.getByRole("searchbox");
  const selected=list.getByRole("option",{selected:true});
  const options=list.getByRole("option");
  await expect(search).toBeFocused();
  await expect(selected).toHaveCount(1);
  const original=await selected.getAttribute("id"); await expect(search).toHaveAttribute("aria-activedescendant",original!); const combined=await inspect(selected); expect(combined.mark).toBe(true); expect(combined.ring).toBeGreaterThanOrEqual(3);
  await search.press("ArrowDown");
  const focused=list.locator(".mm-custom-select-option--focused");
  await expect(focused).not.toHaveAttribute("id", original!);
  const focusId=await focused.getAttribute("id");
  await expect(search).toHaveAttribute("aria-activedescendant",focusId!);
  const keyboard=await inspect(focused);
  const saved=await inspect(selected);
  expect(saved.mark).toBe(true);
  expect(keyboard.mark).toBe(false);
  expect(keyboard.ring).toBeGreaterThanOrEqual(3);
  const untouched=options.nth(0);
  const baseline=await inspect(untouched);
  const hover=options.nth(3);
  await hover.hover();
  await expect(hover).toHaveClass(/mm-custom-select-option--focused/);

  // The rail background transitions briefly; read the settled hover color.
  await expect.poll(async()=> (await inspect(hover)).background).not.toBe(baseline.background);
  await hover.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => undefined)))); const pointed=await inspect(hover);
  const minText=Math.min(combined.text,keyboard.text,saved.text,pointed.text);
  expect(minText).toBeGreaterThanOrEqual(4.5);
  expect(await inspect(selected)).toMatchObject({mark:true});
  if (evidence) await page.screenshot({path:evidence,animations:"disabled"});
  await search.press("Escape");
  await expect(trigger).toBeFocused();
  return {text:minText, ring:Math.min(combined.ring,keyboard.ring)};
}

test("keeps selected and focused rows distinct in rail palettes", async ({page}, testInfo) => {
  test.setTimeout(90_000);
  const bundle=await build({stdin:{contents:`
    import React from "react";
    import { createRoot } from "react-dom/client";
    import { I18nextProvider } from "react-i18next";
    import i18next from "i18next";
    import { CustomSelect } from "./src/ui/CustomSelect";
    import { railCssText } from "./src/ui/styles";
    import { getDeckThemePresetStyle } from "./src/ui/deckThemePresets";
    import { extractMattermostThemeStyle } from "./src/ui/mattermostTheme";
    import { ShadowRootContext } from "./src/ui/ShadowRootContext";
    const id = new URLSearchParams(location.search).get("theme");
    if (id.startsWith("follow")) {
      const dark=id==="follow-dark";
      Object.entries({
        "--center-channel-bg":dark?"#191b1f":"#ffffff","--center-channel-color":dark?"#e3e4e8":"#3f4350",
        "--button-bg":dark?"#4a7ce8":id==="follow-light-weak"?"#fffafa":"#1c58d9",
        "--mention-highlight-link":dark?"#a4f4f4":"#1b1d22","--sidebar-teambar-bg":dark?"#292c33":"#162545"
      }).forEach(([k,v])=>document.documentElement.style.setProperty(k,v));
    }
    const root=document.querySelector("main").attachShadow({mode:"open"});
    const css=document.createElement("style");
    css.textContent=railCssText;
    const mount=document.createElement("div");
    root.append(css,mount);
    const preset=getDeckThemePresetStyle(id);
    const follow=id.startsWith("follow");
    i18next.init({lng:"en",resources:{en:{translation:{select:{filterPlaceholder:"Filter"}}}},initImmediate:false}).then(()=>{
      createRoot(mount).render(<I18nextProvider i18n={i18next}><ShadowRootContext.Provider value={root}>
      <div className="deck-shell" data-theme={follow?"mattermost":preset?"preset":id}
           style={{...follow?extractMattermostThemeStyle():preset,padding:24,width:420}}>
        <CustomSelect ariaLabel="Team" value="design" placeholder="Choose team" allowClear={false} onChange={()=>{}}
          options={[{value:"engineering",label:"Engineering"},{value:"design",label:"Design"},{value:"operations",label:"Operations"},{value:"project",label:"Project"}]}/>
        <div style={{marginTop:320}}>
          <div className="deck-add-menu" style={{position:"static"}}>
            <div className="deck-add-placement"><button className="deck-add-item" data-testid="selected-placement" aria-pressed="true">Same row</button></div>
          </div>
          <button className="deck-merged-watch-chip deck-merged-watch-filter" data-testid="selected-filter" aria-pressed="true">All</button>
          <button className="deck-merged-watch-chip deck-merged-watch-filter" data-testid="unselected-filter" aria-pressed="false">Design</button>
        </div>
      </div></ShadowRootContext.Provider></I18nextProvider>);
    });`,loader:"tsx",resolveDir:process.cwd()},bundle:true,write:false,format:"iife",loader:{".png":"binary"},logLevel:"silent"});
  await page.route("http://127.0.0.1:8089/**",route=>route.fulfill(route.request().url().endsWith("test.js")
    ? {contentType:"text/javascript",body:bundle.outputFiles[0].text}
    : {contentType:"text/html",body:'<meta charset="utf-8"><main></main><script src="/test.js"></script>'}));
  const results=[];
  for (const id of [...DECK_THEME_PRESET_IDS,"light","dark","follow-light","follow-dark","follow-light-weak"]) {
    await page.goto("http://127.0.0.1:8089/?theme="+id);
    const resultsForTheme=await checkMenu(page,page.getByRole("combobox",{name:"Team"}),["mm-quartz","community-dracula"].includes(id)?testInfo.outputPath(id+".png"):undefined);
    const states = await Promise.all(["selected-placement","selected-filter","unselected-filter"].map(key => inspect(page.getByTestId(key))));
    expect(states[0].text, `${id} placement contrast`).toBeGreaterThanOrEqual(4.5);
    expect(states[1].text, `${id} filter contrast`).toBeGreaterThanOrEqual(4.5);
    expect(states[1].weight).toBeGreaterThan(states[2].weight);
    const expected = id === "follow-light" ? [223,232,250] : id === "follow-dark" ? [32,41,59] : null;
    if (expected) {
      expect(states[0].rgb).toEqual(expected);
      expect(states[1].rgb).toEqual(expected);
    }
    results.push({id,...resultsForTheme});
  }
  console.log("RAIL DROPDOWN",JSON.stringify(results));
  await fs.writeFile(testInfo.outputPath("rail-dropdown.json"),JSON.stringify(results,null,2));
});

test("keeps selected and keyboard focus readable in built extension settings", async ({},testInfo) => {
  test.setTimeout(120_000);
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),"deck-dropdown-options-"));
  const extension=path.resolve("dist");
  const browser=await chromium.launchPersistentContext(profile,{channel:"chromium",args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],viewport:{width:1350,height:950}});
  try {
    const worker=browser.serviceWorkers()[0]??await browser.waitForEvent("serviceworker");
    const page=await waitForInstalledOptions(browser,worker);
    const results=[];
    for (const mode of ["light","dark"] as const) {
      await worker.evaluate(mode=>chrome.storage.local.set({"mattermostDeck.language.v1":"ja","mattermostDeck.optionsTheme.v1":mode}),mode);
      await page.reload();
      await expect(page.locator(".options-app")).toHaveAttribute("data-loaded","true");
      await expect(page.locator("body")).toHaveAttribute("data-theme",mode);
      await page.getByTestId("options-nav-appearance").click();
      results.push({mode,...await checkMenu(page,page.locator('button[aria-labelledby="theme-label"]'),testInfo.outputPath("settings-"+mode+".png"))});
    }
    console.log("SETTINGS DROPDOWN",JSON.stringify(results));
    await fs.writeFile(testInfo.outputPath("settings-dropdown.json"),JSON.stringify(results,null,2));
  } finally {
    await browser.close();
    await fs.rm(profile,{recursive:true,force:true});
  }
});
