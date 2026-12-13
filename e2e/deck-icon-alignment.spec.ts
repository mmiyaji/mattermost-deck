import { chromium, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { waitForInstalledOptions } from "./extension-install";
test("aligns header and pane controls under browser zoom and translated labels", async ({},testInfo) => {
  test.setTimeout(220_000);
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

    const bind = (language: string, zoom: number, scale: number) => worker.evaluate(async ({url,language,zoom,scale})=>{
      const tab=(await chrome.tabs.query({})).find(t=>t.url===url);
      if(tab?.id===undefined) throw new Error("Fixture tab missing");
      const key="mattermostDeck.profiles.v1";
      const settings=await chrome.storage.local.get(key);
      const registry=settings[key] as {activeProfileIdByOrigin?:Record<string,string>};
      const profile=registry?.activeProfileIdByOrigin?.[new URL(url).origin];
      if (!profile) throw new Error("Fixture deck profile missing");
      await chrome.tabs.setZoom(tab.id,zoom);
      await chrome.storage.local.set({
        ["mattermostDeck.language.v1.profile."+profile]:language,
        ["mattermostDeck.fontScalePercent.v1.profile."+profile]:String(scale)
      });
    },{url:page.url(),language,zoom,scale});
    const read=()=>worker.evaluate(async url=>{
      const tab=(await chrome.tabs.query({})).find(t=>t.url===url);
      if(tab?.id===undefined)return null;
      const [value]=await chrome.scripting.executeScript({target:{tabId:tab.id},injectImmediately:true,func:()=>{
        const host=document.getElementById("mattermost-deck-root"); if(!host)return null;
        const dom=chrome as typeof chrome & {dom:{openOrClosedShadowRoot:(el:Element)=>ShadowRoot|null}};
        const root=dom.dom.openOrClosedShadowRoot(host);
        const shell=root?.querySelector<HTMLElement>(".deck-shell");
        const header=root?.querySelector(".deck-topbar");
        if(!shell||!header)return null;
        const shellBox=shell.getBoundingClientRect();
        const headerBox=header.getBoundingClientRect();
        const headerActions=Array.from(header.querySelectorAll<HTMLButtonElement>(".deck-topbar-actions > .deck-add-wrap > button")).flatMap(button=>{
          const box=button.getBoundingClientRect();
          const icon=button.querySelector(":scope > svg")?.getBoundingClientRect();
          if (!box.width || !box.height || !icon) return [];
          return [{top:box.top,bottom:box.bottom,width:box.width,height:box.height,iconWidth:icon.width,iconHeight:icon.height,
            more:button.classList.contains("deck-actions-button")}];
        });
        const pick=".deck-topbar button,.deck-drawer-toggle,.deck-column-header button,.deck-column .deck-inline-actions button,.deck-column-add-button";
        const buttons=[...new Set(Array.from(root!.querySelectorAll<HTMLButtonElement>(pick)))];
        const rows=buttons.flatMap(button=>{
          const svg=button.querySelector<SVGSVGElement>("svg");
          const hostBox=button.getBoundingClientRect();
          if(!svg || !hostBox.width || !hostBox.height || hostBox.left>=shellBox.right || hostBox.right<=shellBox.left) return [];
          const b=svg.getBoundingClientRect();
          if(!b.width||!b.height) return [];
          const label=Array.from(button.querySelectorAll("span")).some(el=>{
            const r=el.getBoundingClientRect();
            const p=getComputedStyle(el);
            return el.textContent?.trim() && r.width>2 && r.height>2 && p.visibility!=="hidden" && p.display!=="none";
          });
          const region=button.closest(".deck-topbar")||button.matches(".deck-drawer-toggle")?"header":"pane";
          const painted=svg.getBBox();
          const vb=svg.viewBox.baseVal;
          const opticalY=vb.height ? ((painted.y+painted.height/2)-(vb.y+vb.height/2))*b.height/vb.height : 0;
          const opticalX=vb.width ? ((painted.x+painted.width/2)-(vb.x+vb.width/2))*b.width/vb.width : 0;
          return [{ icon:svg.getAttribute("class")||"", button:button.className, region, label,
            x:+(b.left+b.width/2-hostBox.left-hostBox.width/2).toFixed(2),
            y:+(b.top+b.height/2-hostBox.top-hostBox.height/2).toFixed(2),
            opticalX:+opticalX.toFixed(2),opticalY:+opticalY.toFixed(2),
            clipped:b.left<hostBox.left-.75||b.right>hostBox.right+.75||b.top<hostBox.top-.75||b.bottom>hostBox.bottom+.75,
            headerOverflow:region==="header" && hostBox.right>headerBox.right+.75
          }];
        });
        return {language:shell.lang,zoom:devicePixelRatio,scale:Number(getComputedStyle(shell).getPropertyValue("--deck-font-scale")),
          width:Math.round(shellBox.width),compact:header.classList.contains("deck-topbar--collapsed"),rows,headerActions};
      }});
      return value.result;
    },page.url());
    await expect.poll(async()=> (await read())?.rows.length,{timeout:25000}).toBeGreaterThanOrEqual(10);
    const results=[];
    for(const lang of ["ja","en","de","fr"]) {
      for(const [zoom,scale,viewport] of [[.8,100,1440],[1,100,1440],[1.25,100,1440],[1.5,140,1440],[1.5,140,1920]]) {
        await page.setViewportSize({width:viewport,height:900}); await bind(lang,zoom,scale);
        let sample=await read();
        await expect.poll(async()=> {
          sample=await read();
          return sample&&[sample.language,Math.round(sample.zoom*100),Math.round(sample.scale*100)];
        },{timeout:15000}).toEqual([lang,Math.round(zoom*100),scale]);
        if(!sample)throw new Error("No layout captured");
        results.push({...sample,browserZoom:zoom,textScale:scale,viewport});
        console.log("LAYOUT",lang,zoom,scale,sample.width,sample.rows.length,JSON.stringify(sample.rows.filter(r=>Math.abs(r.y)>1.01||(!r.label&&Math.abs(r.x)>1.01)||r.clipped||r.headerOverflow)));
        if((lang==="ja"&&zoom===1)||(lang==="de"&&zoom===1.5&&viewport===1920)) {
          await page.screenshot({path:testInfo.outputPath(lang+"-"+zoom+".png"),animations:"disabled"});
        }
      }
    }
    await fs.writeFile(testInfo.outputPath("alignment.json"),JSON.stringify(results,null,2));
    if (process.env.DECK_ALIGNMENT_BASELINE !== "1") {
      for(const row of results) {
        const more=row.headerActions.find(action=>action.more);
        expect(more).toBeDefined();
        expect(Math.abs(more!.width-more!.height)).toBeLessThanOrEqual(1);
        for (const action of row.headerActions) {
          expect(Math.abs(action.top-more!.top)).toBeLessThanOrEqual(1);
          expect(Math.abs(action.bottom-more!.bottom)).toBeLessThanOrEqual(1);
          expect(Math.abs(action.iconWidth-more!.iconWidth)).toBeLessThanOrEqual(1);
          expect(Math.abs(action.iconHeight-more!.iconHeight)).toBeLessThanOrEqual(1);
        }
        expect(row.rows.every(r=>!r.clipped&&!r.headerOverflow&&Math.abs(r.y)<=1.01&&(r.label||Math.abs(r.x)<=1.01)&&Math.abs(r.opticalY)<=1.5&&(r.label||Math.abs(r.opticalX)<=1.5)),
          row.language+" zoom "+row.browserZoom+" text "+row.textScale+" "+JSON.stringify(row.rows.filter(r=>r.clipped||r.headerOverflow||Math.abs(r.y)>1.01||!r.label&&Math.abs(r.x)>1.01))).toBe(true);
      }
    }
  } finally {
    await context.close(); await fs.rm(directory,{recursive:true,force:true});
  }
});
