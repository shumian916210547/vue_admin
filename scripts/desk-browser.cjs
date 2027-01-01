const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const dist = path.resolve(__dirname, "../dist");
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon" };

/** @returns {Promise<http.Server>} 仅在回环地址提供生产构建产物，未命中 Vue 路由使用入口 HTML。 */
async function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const name = path.resolve(dist, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
      if (name !== dist && !name.startsWith(dist + path.sep)) { res.writeHead(404).end(); return; }
      const file = (await fs.stat(name).catch(() => null))?.isFile() ? name : path.join(dist, "index.html");
      const data = await fs.readFile(file);
      res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch { res.writeHead(500).end(); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return server;
}
const auth = {
  user: { objectId: "qa-member", name: "测试成员", username: "fixture", role: { className: "Role", objectId: "qa-role" }, systemOptions: {} },
  company: { objectId: "qa-company", name: "界面回归演示" },
  role: { objectId: "qa-role", module: [{ objectId: "qa-module" }, { objectId: "qa-rows" }] },
  isAdmin: false, csrfToken: "isolated-fixture",
};
const tasks = Array.from({length: 9}, (_, i) => ({
  id: "fixture-id-" + i, title: i === 0 ? "=样例0" : "样例" + i, page: "qa-rows", due: "2027-01-05",
  done: false, priority: "normal", estimate: 10, spent: i,
}));
tasks.push({id:"unrecorded",title:"未记实耗样例",page:null,done:false,priority:"normal"},
  {id:"finished",title:"已经完成样例",done:true,priority:"normal",spent:99});
tasks[3].slot = { day: "2027-01-06", from: 540, to: 585 };
tasks[2].slot = { day: "2027-01-01", from: 540, to: 585 };
tasks[0].steps = [{ title: "步骤样例", done: false }];
tasks[0].follow = { kind: "waiting", reason: "待核对", next: "取得回执", day: "2020-01-01", deferrals: 3 };
tasks[1].journal = { "2027-01-01": 1 };
tasks[1].unallocated = null;
/** @returns {Promise<void>} 两种宽度下验证生产 SPA 的导出，API 使用新建的合成夹具，无真实请求。 */
async function main() {
  const server = await startServer();
  const base = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.ADMIN_UI_BROWSER_EXECUTABLE ? { executablePath: process.env.ADMIN_UI_BROWSER_EXECUTABLE } : {}) });
    const revision = 10;
    let refresh = 0, fail = false, changed = false;
    for (const width of [1440,390]) {
      const ctx = await browser.newContext({viewport:{width,height:900}, serviceWorkers:"block", acceptDownloads:true});
      const page = await ctx.newPage();
      const issues = [];
      let unlock;
      const hold = new Promise(resolve => { unlock = resolve; });
      page.on("pageerror", e => issues.push(e.message));
      let downloads=0;
      page.on("download",()=>downloads++);
      await page.route("**/*", async route => {
        const req=route.request(), url=new URL(req.url());
        if (url.origin!==base) return route.abort();
        if(!url.pathname.startsWith("/api/")) return route.continue();
        /** @param {unknown} data 模拟结果。 @param {number} [status=200] 响应状态。 @returns {Promise<void>} 返回内存数据。 */
        const respond=(data,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(status===200?{data}:{error:{message:"模拟失败"}})});
        if(url.pathname.startsWith("/api/auth/")) return respond(auth);
        if(url.pathname==="/api/account/desk") {
          if (req.method() === "POST") {
            const command = req.postDataJSON();
            if (command.action === "remove") {
              assert.equal(command.id, "fixture-id-8");
              return respond({ revision: revision + 1, tasks: tasks.filter(item => item.id !== command.id),
                tracking: false, pages: ["qa-rows"], pins: [], recent: [] });
            }
            assert.equal(command.action, "add");
            await hold;
            return respond({}, 422);
          }
          assert.equal(req.method(),"GET");
          refresh++;
          if(fail) return respond({},503);
          return respond({revision:revision+(changed?1:0),tasks,tracking:false,pages:["qa-rows"],pins:[],recent:[],taskBatch:true,journalSupport:true,progressSupport:true,slotSupport:true,planning:true,capacity:{week:[60,60,60,60,60,0,0],overrides:[]}});
        }
        if (url.pathname === "/api/intake") {
          assert.equal(req.postDataJSON().action, "options");
          return respond({ writable: true, policy: { rules: [] }, mapping: { content: {} }, columns: [
            { key: "name", label: "品名", type: "String", required: true },
            { key: "stock", label: "库存", type: "Number" }, { key: "status", label: "状态", type: "String" },
          ] });
        }
        if (url.pathname === "/api/account/views/Record") return respond({ items: [], revision: 0, cardLayouts: true });
        if(url.pathname==="/api/data/query"){
          const q=req.postDataJSON();
          if(q.className==="Module") return respond({data:[{objectId:"qa-module",name:"运营",path:"regression",menu:true,routes:[{objectId:"qa-rows",name:"工作台",path:"rows",menu:true,targetClass:"Record",pageComponent:"/Wrapper"}]}],count:1});
          if (q.className === "Schema") return respond({ data: [{ objectId: "schema", fields: {
            name: { type: "String", chineseName: "品名", isTable: true },
            status: { type: "String", chineseName: "状态", isTable: true },
            stock: { type: "Number", chineseName: "库存", isTable: true },
            day: { type: "Date", chineseName: "采集日期", isTable: true },
            avatar: { type: "String", chineseName: "图片", isTable: true },
            info: { type: "Object", chineseName: "规格", isTable: true },
            other: { type: "String", chineseName: "其他", isTable: false },
          } }], count: 1 });
          if (q.className === "Record") return respond({ data: [
            { objectId: "a", name: "芯片", status: "复核", stock: 0, other: "隐藏内容", info: { lot: "批次A" }, day: { __type: "Date" } },
            { objectId: "b", name: "电阻", status: "复核", stock: 12 },
            { objectId: "c", name: "电容", status: "复核" },
            { objectId: "d", name: "二极管", status: "完成", stock: 2 },
            { objectId: "e", name: "电感", status: "完成", stock: 1 },
          ], count: 5 });
          return respond({data:[],count:0});
        }
        return respond({});
      });
      await page.goto(base+"/home");
      const desk=page.locator(".desk");
      await desk.getByRole("button",{name:"未完成 10",exact:true}).waitFor();
      await desk.getByRole("button", { name: "时段计划" }).click();
      const slots = page.getByRole("dialog", { name: "时段计划" });
      await slots.getByLabel("计划日", { exact: true }).fill("2027-01-01");
      await slots.getByLabel("时段事项").selectOption("fixture-id-0");
      await slots.getByText(/时段重叠/).waitFor();
      await slots.getByLabel("开始时刻").fill("09:45");
      await slots.getByText("保存前核对").waitFor();
      assert(await slots.locator(".slots").evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      await page.keyboard.press("Escape");
      await slots.waitFor({ state: "hidden" });
      await desk.getByRole("button", { name: "个人排期", exact: true }).click();
      const planner = page.getByRole("dialog", { name: "个人排期" });
      await planner.getByText("按周期创建", { exact: true }).click();
      await planner.getByLabel("首次日期").fill("2027-01-01");
      await planner.getByLabel("重复方式").selectOption("custom");
      for (const name of ["周一", "周五"]) await planner.getByRole("checkbox", { name, exact: true }).check();
      await planner.getByText(/2027-01-01、2027-01-04、2027-01-08/).waitFor();
      await planner.getByLabel("重复方式").selectOption("end");
      await planner.getByText(/2027-01-29、2027-02-26、2027-03-31/).waitFor();
      await planner.getByLabel("起始日", { exact: true }).fill("");
      await planner.getByText("当前没有匹配的未完成事项。").waitFor();
      await page.keyboard.press("Escape");
      await planner.waitFor({ state: "hidden" });
      console.log("PASS " + width + "px 空档、相邻时段、指定星期、月末与无效周窗口");
      await desk.getByRole("button", { name: "应跟进 1", exact: true }).click();
      assert.equal(await desk.locator(".desk__row").count(), 1);
      await desk.getByRole("button", { name: "执行与跟进 =样例0" }).click();
      const progress = page.getByRole("dialog", { name: "执行与跟进" });
      await progress.getByText(/已延期 3 次/).waitFor();
      assert(await progress.getByRole("button", { name: "完成此事项" }).isDisabled());
      assert(await progress.locator(".progress").evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      await progress.getByRole("button", { name: "执行步骤" }).click();
      await progress.getByRole("checkbox", { name: "完成步骤 1 步骤样例" }).check();
      await page.keyboard.press("Escape");
      await page.locator(".el-message-box").getByRole("button", { name: "取消", exact: true }).click();
      assert(await progress.getByRole("checkbox").isChecked());
      await page.locator(".el-message-box").waitFor({ state: "hidden" });
      await progress.getByRole("checkbox").focus();
      await page.keyboard.press("Escape");
      await page.locator(".el-message-box").getByRole("button", { name: "确认", exact: true }).click();
      await progress.waitFor({ state: "hidden" });
      await desk.getByRole("button", { name: "清除待办筛选" }).click();
      console.log("PASS " + width + "px 跟进队列、阻止提前结单、执行草稿关闭确认");
      await desk.getByRole("button", { name: "记工簿" }).click();
      const journal = page.getByRole("dialog", { name: "记工簿" });
      await journal.getByRole("button", { name: "工时周报" }).click();
      await journal.getByLabel("周内任一天").fill("2027-01-01");
      await journal.getByText(/本周已记 1 分钟/).waitFor();
      assert(await journal.locator(".journal").evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      changed = true;
      await journal.getByRole("button", { name: "下载本周记工明细 CSV" }).click();
      await page.locator(".el-message-box").getByRole("button", { name: "确认", exact: true }).click();
      await journal.getByText("周报已有变化，请核对后重试。").waitFor();
      assert.equal(downloads, 0);
      await page.keyboard.press("Escape");
      await journal.waitFor({ state: "hidden" });
      changed = false;
      await desk.getByRole("button", { name: "刷新工作台", exact: true }).click();
      await desk.getByRole("button", { name: "记工簿", disabled: false }).waitFor();
      console.log("PASS " + width + "px 记工周报、可用时间、版本变化停下载");
      await desk.getByRole("button", { name: "交接核对" }).click();
      const brief = page.getByRole("dialog", { name: "交接核对" });
      await brief.getByLabel("只看晚于截止日的事项").check();
      await brief.getByText("时段日 2027-01-06 晚于截止 1 天").waitFor();
      await brief.getByRole("checkbox", { name: "交接 样例3", exact: true }).check();
      await brief.getByLabel("只看晚于截止日的事项").uncheck();
      const briefPreview = brief.getByLabel("简报预览", { exact: true });
      assert.equal(await briefPreview.inputValue(), "");
      await brief.getByRole("checkbox", { name: "交接 =样例0", exact: true }).check();
      assert(!(await briefPreview.inputValue()).includes("取得回执"));
      await brief.getByLabel("包含下一步原文").check();
      const proposal = await briefPreview.inputValue();
      assert(proposal.includes("取得回执") && !proposal.includes("待核对") && !proposal.includes("fixture-id"));
      assert(await brief.locator(".brief").evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      await brief.getByRole("button", { name: "复验并下载简报" }).click();
      changed = true;
      await page.locator(".el-message-box").getByRole("button", { name: "下载到本机" }).click();
      await brief.getByText("清单已变化，请重新勾选并核对预览。").waitFor();
      assert.equal(downloads, 0);
      assert.equal(await briefPreview.inputValue(), "");
      changed = false;
      await page.keyboard.press("Escape");
      await brief.waitFor({ state: "hidden" });
      await desk.getByRole("button", { name: "刷新工作台", exact: true }).click();
      await desk.getByRole("button", { name: "记工簿", disabled: false }).waitFor();
      console.log("PASS " + width + "px 截止异常、换范围清选择、简报默认省略下一步、版本变化停下载");
      await desk.getByRole("button", { name: "添加待办" }).click();
      const edit = page.getByRole("dialog", { name: "添加待办" });
      const title = edit.getByPlaceholder("例如复核新成员的岗位");
      await title.fill("   ");
      await edit.getByText(/不能只填空格/).waitFor();
      await title.fill("未记实耗样例");
      await edit.getByText(/已有同标题/).waitFor();
      const request = page.waitForRequest(req => req.url().endsWith("/api/account/desk") && req.method() === "POST");
      await edit.getByRole("button", { name: "保存待办" }).click();
      await request;
      assert(await edit.getByRole("button", { name: "取消" }).isDisabled());
      assert(await title.isDisabled());
      await page.keyboard.press("Escape");
      assert(await edit.isVisible());
      unlock();
      await edit.getByRole("button", { name: "取消", disabled: false }).waitFor();
      await page.keyboard.press("Escape");
      const prompt = page.locator(".el-message-box");
      await prompt.getByRole("button", { name: "取消" }).click();
      assert.equal(await title.inputValue(), "未记实耗样例");
      await edit.getByRole("button", { name: "取消" }).click();
      await prompt.getByRole("button", { name: "确认", exact: true }).click();
      await edit.waitFor({ state: "hidden" });
      await desk.getByRole("button", { name: "刷新工作台", exact: true }).click();
      await desk.getByRole("button", { name: "记工簿", disabled: false }).waitFor();
      console.log("PASS " + width + "px 待办标题和重名提示、提交中锁定、失败后保留草稿与退出确认");
      await desk.getByText("按页面、期限与工时筛选",{exact:true}).click();
      await desk.getByLabel("待办工时核查").selectOption("recorded");
      await desk.getByLabel("待办顺序").selectOption("spent");
      await desk.getByRole("button",{name:"下载匹配的待办 CSV（9 项）"}).waitFor();
      await desk.getByRole("button", { name: "移除条件 实耗用时长优先" }).click();
      assert.equal(await desk.getByLabel("待办工时核查").inputValue(), "recorded");
      await desk.getByLabel("待办顺序").selectOption("spent");
      await desk.getByRole("button", { name: "分段浏览" }).click();
      await desk.getByLabel("跳到待办段").selectOption("1");
      await desk.getByText("正在显示第 9–9 项，共 9 项").waitFor();
      const last = desk.locator(".desk__row");
      assert(await last.evaluate(el => el === document.activeElement));
      assert.equal(await last.getByRole("button", { name: "编辑", exact: true }).getAttribute("aria-describedby"), await last.locator("strong").getAttribute("id"));
      await desk.getByRole("button", { name: "折叠", exact: true }).click();
      console.log("PASS " + width + "px 按项移除筛选、跨段定位、焦点和编辑关联说明");
      const first = await desk.locator(".desk__row strong").first().innerText();
      assert.equal(first,"样例8");
      assert.equal(await desk.locator(".desk__row").count(),4);
      await desk.getByRole("button",{name:"下载匹配的待办 CSV（9 项）"}).click();
      await page.locator(".el-message-box").getByRole("button",{name:"取消",exact:true}).click();
      assert.equal(downloads,0);
      await desk.getByRole("button",{name:"下载匹配的待办 CSV（9 项）"}).click();
      const beforeRefresh = refresh;
      const downloaded=page.waitForEvent("download");
      await page.locator(".el-message-box").getByRole("button",{name:"确认",exact:true}).click();
      const download=await downloaded;
      assert.equal(refresh, beforeRefresh + 1);
      const csv=await fs.readFile(await download.path(),"utf8");
      assert.equal(csv.split("\r\n").length,10);
      assert(csv.indexOf("样例8")<csv.indexOf("样例1"));
      assert(csv.includes("'=样例0") && csv.includes('"0"'));
      assert(!csv.includes("fixture-id-")&&!csv.includes("qa-rows")&&!csv.includes("已经完成样例")&&!csv.includes("未记实耗样例"));
      const dims=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth}));
      assert(dims.doc<=dims.width+1,JSON.stringify(dims));
      changed=true;
      await desk.getByRole("button",{name:"下载匹配的待办 CSV（9 项）"}).click();
      await page.locator(".el-message-box").getByRole("button",{name:"确认",exact:true}).click();
      await desk.getByText("待办或筛选已变化，请核对后重新下载。").waitFor();
      assert.equal(downloads,1);
      changed=false;
      fail=true;
      await desk.getByRole("button",{name:"下载匹配的待办 CSV（9 项）"}).click();
      await page.locator(".el-message-box").getByRole("button",{name:"确认",exact:true}).click();
      await desk.getByText("个人数据暂不可用，可继续搜索菜单").waitFor();
      assert.equal(downloads,1);
      fail=false;
      await desk.getByRole("button", { name: "刷新工作台", exact: true }).click();
      const current = desk.locator(".desk__row").first();
      await current.getByText("样例8", { exact: true }).waitFor();
      await current.getByRole("button", { name: "删除", exact: true }).click();
      await prompt.getByRole("button", { name: "确认", exact: true }).click();
      await current.getByText("样例7", { exact: true }).waitFor();
      await prompt.waitFor({ state: "hidden" });
      assert(await current.evaluate(el => el === document.activeElement));
      console.log("PASS " + width + "px 单项删除确认后焦点保留在原位后继事项");
      await page.goto(base + "/regression/rows");
      await page.getByRole("button", { name: /^个人视图（/ }).click();
      const appearance = page.getByRole("dialog", { name: "个人视图" });
      await appearance.getByLabel("阅读方式").selectOption("cards");
      await appearance.getByLabel("卡片分组").selectOption("status");
      await appearance.getByLabel("卡片首屏列数").selectOption("2");
      await appearance.getByRole("button", { name: "仅应用布局" }).click();
      const cards = page.getByRole("region", { name: "业务卡片" });
      await cards.getByText("仅整理本页 5 行 · 2 组").waitFor();
      const item = cards.locator("article").first();
      assert.equal(await cards.locator("article details dl").count(), 0);
      await item.locator("summary").click();
      await item.getByText("未设置", { exact: true }).first().waitFor();
      assert.equal(await item.locator("img").count(), 0);
      await item.getByText("展开规格详情").click();
      await item.getByText(/批次A/).waitFor();
      await cards.getByRole("button", { name: "回到本页查找" }).last().click();
      assert(await cards.locator(".cards__tools summary").evaluate(el => el === document.activeElement));
      await page.keyboard.press("Enter");
      await cards.getByLabel("本页关键词").fill("隐藏内容");
      await cards.getByText(/当前页没有符合条件/).waitFor();
      await cards.getByLabel("本页关键词").fill("");
      await cards.getByRole("combobox", { name: "重点列" }).selectOption("stock");
      await cards.getByText("库存小计 12 · 有效 2/3").waitFor();
      await cards.getByLabel("组内顺序").selectOption("desc");
      assert.match(await item.innerText(), /电阻/);
      await cards.getByLabel("只看重点列未填写").check();
      await cards.getByText("库存小计 无样本 · 有效 0/1").waitFor();
      assert.match(await item.innerText(), /电容/);
      assert(await cards.evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      console.log("PASS " + width + "px 真实业务页入口、图片空值、对象详情、隐藏列排除、卡片小计与缺量排序");
      await page.getByRole("button", { name: "导入与质量" }).click();
      const input = page.getByRole("dialog", { name: "导入与质量" });
      await input.getByLabel("CSV 分隔符").selectOption(";");
      await input.getByLabel("源数据").fill("品名;库存;状态\n7;10%;A\n8;(2.5);A\n9;0;B");
      await input.getByRole("button", { name: "解析 CSV" }).click();
      await input.getByLabel("映射品名").selectOption("status");
      await input.getByText("重复映射到状态 · 品名、状态").waitFor();
      await input.getByText("必填字段未映射 · 品名").waitFor();
      await input.getByLabel("映射品名").selectOption("name");
      await input.getByRole("button", { name: "修正草稿" }).click();
      await input.getByText("本批列检查", { exact: true }).click();
      await input.getByLabel("检查源列").selectOption({ label: "状态" });
      await input.getByRole("button", { name: "重复组 1 第 2 条" }).click();
      assert(await input.getByLabel("修正状态").evaluate(el => el === document.activeElement));
      await input.getByText("批量整理草稿", { exact: true }).click();
      const action = input.getByLabel("整理方式");
      await action.selectOption("pad");
      await input.getByLabel("编码宽度").fill("4");
      await input.getByText("选择应用行（3/3）").click();
      await input.getByRole("checkbox", { name: "跳过原数据行 3" }).check();
      await input.getByRole("button", { name: "应用整理（2 格）" }).click();
      assert.equal(await input.getByLabel("修正品名").inputValue(), "0008");
      await action.selectOption("negative");
      await input.getByRole("button", { name: "应用整理（1 格）" }).click();
      assert.equal(await input.getByLabel("修正库存").inputValue(), "-2.5");
      await input.getByRole("button", { name: "还原原格 库存" }).click();
      assert.equal(await input.getByLabel("修正库存").inputValue(), "(2.5)");
      assert(await input.locator(".intake").evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      console.log("PASS " + width + "px 分号导入、映射纠错、重复跳转、选择性补零、括号负数与单格还原");
      assert(!issues.length,issues.join("\n"));
      console.log("PASS "+width+"px 实际首页: 工时筛选、倒序、跨段CSV、取消、清单变化、刷新失败、不横向溢出");
      await ctx.close();
    }
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
