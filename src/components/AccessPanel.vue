<template>
  <el-button size="small" @click="open">权限中心</el-button>
  <el-dialog v-model="shown" title="权限中心" append-to-body destroy-on-close width="min(700px, 95vw)" top="5vh"
    :show-close="!busy" :close-on-click-modal="false" :close-on-press-escape="!busy" @closed="clear">
    <section class="access" :aria-busy="busy">
      <div class="access__bar">
        <el-button v-for="(title, key) in sections" :key="key" size="small" :disabled="busy"
          :type="mode === key ? 'primary' : 'default'" @click="switchTo(key)">{{ title }}</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <fieldset :disabled="busy">
        <template v-if="mode === 'backlog' && admin">
          <p>每项单独统计，可能重叠。逾期按当前环节等待满 168 小时计算。复查取每人每页最后一次登记，不会自动改权。</p>
          <el-button size="small" @click="switchTo('backlog')">刷新概览</el-button>
          <div class="access__cards" v-if="stats">
            <button v-for="[key, title, tab] in metrics" :key="key" type="button" @click="drill(tab, key)">
              <strong>{{ stats[key] }}</strong> {{ title }}
            </button>
          </div>
        </template>
        <template v-else-if="mode === 'timeline' && admin">
          <el-button size="small" @click="back">返回原清单</el-button>
          <p>办理轨迹 · {{ anchor.memberName }}（{{ anchor.person }}） · 页面 {{ anchor.page_id }}</p>
          <p>此处按登记时间展示申请和复查。权限实际生效以实时查询为准。</p>
          <article v-for="item in rows?.items" :key="item.id + item.event">
            <strong>{{ events[item.event] }} · {{ item.class_name }}</strong>
            <p>{{ time(item.at) }} · 经办 {{ item.actor }}</p>
            <p v-if="item.capability">{{ intent(item.requested, item.capability) }}</p>
            <p>{{ item.note }}</p>
            <small>单号 {{ item.id }}</small>
          </article>
          <div v-if="rows" class="access__bar">
            <el-button size="small" :disabled="page === 1" @click="loadTrail(page - 1)">上一页</el-button>
            第 {{ page }} 页
            <el-button size="small" :disabled="!rows.more" @click="loadTrail(page + 1)">下一页</el-button>
          </div>
        </template>
        <template v-else-if="mode === 'inspect'">
          <p>{{ admin ? "核对实际授权，登记复查结论。仅显示本企业普通成员。" : "查看岗位已分配的业务页。缺少页面时请联系企业管理员。" }}</p>
          <div v-if="admin" class="access__bar">
            <label>成员搜索<input v-model.trim="term" maxlength="65" placeholder="姓名片段或 #完整标识" @keyup.enter="search(1, term)"></label>
            <el-button size="small" @click="search(1, term)">查找成员</el-button>
            <el-button size="small" :disabled="number === 1" @click="search(number-1, directoryTerm)">上一组</el-button>
            <el-button size="small" :disabled="!more" @click="search(number+1, directoryTerm)">下一组</el-button>
          </div>
          <p v-if="admin && !busy" role="status">{{ directoryTerm || "全部在用成员" }} · 第 {{ number }} 组 · {{ people.length }} 人</p>
          <label v-if="admin && people.length">普通成员
            <select v-model="person" aria-label="选择普通成员" @change="choose">
              <option value="" disabled>请选择成员</option>
              <option v-for="item in people" :key="item.id" :value="item.id">{{ item.name }} · {{ item.id }}</option>
            </select>
          </label>
          <template v-if="info">
            <p>岗位 · {{ info.role }}</p>
            <p v-if="!info.pages.length">尚未分配动态业务页</p>
            <label v-else>已分配页面
              <select v-model="pageId" aria-label="选择业务页面" @change="check">
                <option value="" disabled>选择后检查本页权限</option>
                <option v-for="item in info.pages" :key="item.id" :value="item.id">{{ item.name }} · {{ item.id }}</option>
              </select>
            </label>
          </template>
          <article v-if="snapshot">
            <strong>当前授权 · {{ snapshot.className }}</strong>
            <p>{{ describe(snapshot) }}</p>
            <p v-if="snapshot.areas?.length">有效组织标识 · {{ snapshot.areas.join("、") }}</p>
            <p>此刻的岗位操作权不保证可访问特定业务行。每次读写仍按组织与实际权限校验。</p>
            <div v-if="!admin" class="access__compare">
              <p role="status">{{ changes }}</p>
              <div class="access__bar">
                <el-button size="small" @click="remember('remember')">{{ diff ? "更新个人基准" : "记为个人基准" }}</el-button>
                <el-button size="small" v-if="diff" @click="remember('forget')">清除基准</el-button>
              </div>
            </div>
            <div v-if="admin" class="access__bar">
              <label>核查结论<select v-model="decision" aria-label="核查结论">
                <option value="retain">建议保留</option><option value="adjust">需要调整</option>
              </select></label>
              <label>复查间隔（天）<input type="number" min="1" max="365" v-model.number="days"></label>
            </div>
            <label v-else>希望变更的权限
              <select v-model="capability" aria-label="希望变更的权限">
                <option v-for="key in ['insert','edit','remove']" :key="key" :value="key">{{ intent(!snapshot.actions.includes(key), key) }}</option>
              </select>
            </label>
            <p>此处不改变权限。说明仅写必要事由，请勿填写业务值、凭据或个人隐私。</p>
            <input v-model="reason" maxlength="300" placeholder="填写事由" aria-label="办理事由">
            <div class="access__bar">
              <el-button type="primary" :disabled="!reason.trim()" @click="submit">{{ admin ? "登记复查" : "提交变更申请" }}</el-button>
              <el-button @click="check">重新检查</el-button>
            </div>
          </article>
        </template>
        <template v-else>
          <p v-if="cases && admin">批准后请在原岗位或成员编辑器手工配置，再核对生效。改岗位会影响同岗人员，先预览范围。对方会看到处理说明。</p>
          <p v-else-if="cases">批准仅表示同意办理。核验通过记录当时的结果，现行权限请在自查页核对。</p>
          <p v-else>每人每页取最近一次登记，按复查日期排序。到期不会撤权。选择全部历史可回看旧结论。</p>
          <div class="access__bar">
            <select v-model="filter" aria-label="按状态查找" @change="refresh(1)">
              <option v-for="(label, value) in filters" :key="value" :value="value">{{ label }}</option>
            </select>
            <el-button size="small" @click="refresh(1)">刷新列表</el-button>
          </div>
          <details>
            <summary>组合查找</summary>
            <div class="access__grid">
              <label v-if="admin">成员标识<input v-model.trim="draft.person" maxlength="64" placeholder="精确标识"></label>
              <label>业务表标识<input v-model.trim="draft.className" maxlength="128" placeholder="完整表名"></label>
              <label v-if="cases">申请操作<select v-model="draft.capability">
                <option value="">不限操作</option><option v-for="op in ['insert','edit','remove']" :key="op" :value="op">{{ names[op] }}</option>
              </select></label>
              <label v-if="cases">变更方向<select v-model="draft.direction">
                <option value="">全部方向</option><option value="add">增加</option><option value="return">交回</option>
              </select></label>
            </div>
            <div class="access__bar">
              <el-button size="small" @click="apply">应用组合</el-button>
              <el-button size="small" @click="clearFilter">清空条件</el-button>
            </div>
          </details>
          <p v-if="appliedLabel">生效条件 · {{ appliedLabel }}</p>
          <template v-if="admin && rows?.items.length">
            <details>
              <summary>导出当页凭据</summary>
              <p>仅本页所列办理信息与标识，排除自由文本、组织范围与成员姓名。导出后请妥善保管。</p>
              <el-button size="small" @click="download">下载当页台账</el-button>
            </details>
          </template>
          <p v-if="rows && !rows.items.length" role="status">当前条件下没有记录</p>
          <article v-for="row in rows?.items" :key="row.id">
            <strong>{{ row.pageName || row.class_name }} · {{ cases ? states[row.state] : row.decision === 'adjust' ? "需要调整" : "建议保留" }}</strong>
            <p>{{ row.memberName || "本人" }} · {{ time(row.created_at) }}</p>
            <div v-if="admin" class="access__bar">
              <el-button size="small" @click="trail(row)">办理轨迹</el-button>
              <el-button size="small" @click="renew(row)">发起新复查</el-button>
            </div>
            <details><summary>核对标识</summary>{{ row.class_name }} · 成员 {{ row.person }} · 页面 {{ row.page_id }}</details>
            <template v-if="cases">
              <p>{{ intent(row.requested, row.capability) }} · {{ row.reason }}</p>
              <p v-if="row.decision">{{ time(row.decided_at) }} · {{ row.reviewer }} · {{ row.decision }}</p>
              <p v-if="row.final_note">{{ time(row.finished_at) }} · {{ row.verified_by }} · {{ row.final_note }}</p>
              <el-button v-if="!admin && row.state === 'open'" size="small" @click="act('cancelled',row)">撤回申请</el-button>
              <template v-if="admin && ['open','accepted'].includes(row.state)">
                <el-button size="small" @click="compare(row)">核对现行权限</el-button>
                <input v-model="comments[row.id]" maxlength="300" aria-label="办理说明" placeholder="填写办理说明">
                <div v-if="row.state === 'open'" class="access__bar">
                  <el-button size="small" @click="act('accepted',row)">批准办理</el-button>
                  <el-button size="small" @click="act('denied',row)">拒绝申请</el-button>
                </div>
                <div v-else class="access__bar">
                  <el-button size="small" @click="act('verified',row)">核验并结案</el-button>
                  <el-button size="small" @click="act('stopped',row)">停止办理</el-button>
                </div>
              </template>
            </template>
            <template v-else>
              <p>{{ row.reviewer }} · {{ row.reason }}</p>
              <p>{{ describe(row.captured) }}</p>
              <p>{{ Number(row.version_rank) > 1 ? "已被新结论替代" : row.due ? "已到复查日期" : "下次复查" }} · {{ time(row.due_at) }}</p>
              <div class="access__bar">
                <el-button size="small" @click="compare(row)">比对现行权限</el-button>
                <el-button size="small" @click="previous(row)">对比上次登记</el-button>
              </div>
              <p v-if="prior[row.id]" class="access__compare" role="status">{{ prior[row.id] }}</p>
            </template>
            <div v-if="checked[row.id]" class="access__compare" role="status">
              <strong v-if="!cases">{{ checked[row.id].changed ? "授权已有变化" : "与登记一致" }}</strong>
              <p>现行 · {{ describe(checked[row.id].current) }}</p>
              <p v-if="!cases && checked[row.id].changed">组织标识 · {{ row.captured.areas?.join("、") || "无" }} → {{ checked[row.id].current.areas?.join("、") || "无" }}</p>
            </div>
          </article>
          <div v-if="rows" class="access__bar">
            <el-button size="small" :disabled="page === 1" @click="refresh(page - 1)">上一页</el-button>
            第 {{ page }} 页
            <el-button size="small" :disabled="!rows.more" @click="refresh(page + 1)">下一页</el-button>
          </div>
        </template>
      </fieldset>
    </section>
  </el-dialog>
</template>
<script setup>
import { ref, computed } from "vue";
import { ElMessageBox } from "element-plus";
import { CsvSheet } from "@/utils/csv";
import { request } from "@/service/api-client";
import { getCurrentAuthContext } from "@/service/parse-client";

const admin = Boolean(getCurrentAuthContext()?.isAdmin);
const sections = admin ? { inspect: "成员核对", cases: "变更办理", certificates: "复查台账", backlog: "待办概览" } : { inspect: "权限自查", cases: "我的申请" };
const states = { open: "待处理", accepted: "已批准待核验", denied: "已拒绝", cancelled: "已撤回", stopped: "已停止", verified: "已核验结案" };
const names = { query: "查询", insert: "新增", edit: "编辑", remove: "删除" };
const shown = ref(false), busy = ref(false), error = ref("");
const info = ref(null), people = ref([]), person = ref(""), pageId = ref(""), snapshot = ref(null);
const diff = ref(null), revision = ref(0);
const changes = computed(() => {
  const d = diff.value;
  if (!d) return "可记住本页权限，回来时查看变化。仅本人可用。";
  const result = [d.target && "页面目标已变更", d.role && "岗位已变化", d.scope && "组织范围已变化",
    ...d.gained.map((key) => "增加" + names[key]), ...d.lost.map((key) => "失去" + names[key])].filter(Boolean);
  return "相比 " + time(d.at) + " · " + (result.join("、") || "权限未变");
});
const decision = ref("retain"), days = ref(90), capability = ref("edit"), reason = ref("");
const mode = ref("inspect"), rows = ref(null), page = ref(1), filter = ref("all"), comments = ref({}), checked = ref({});
const cases = computed(() => mode.value === "cases");
const filters = computed(() => cases.value ? { all: "全部状态", ...states, stale: "当前环节已等七天" } :
  { all: "最近结论", due: "已到期", soon: "七天内到期", adjust: "待调整", history: "全部历史" });

const metrics = [["open", "待处理申请", "cases"], ["accepted", "已批待核验", "cases"], ["stale", "当前环节等待满七天", "cases"],
  ["due", "复查到期", "certificates"], ["soon", "七天内到期", "certificates"], ["adjust", "建议调整", "certificates"]];
const events = { ...states, submitted: "提交申请", retain: "复查建议保留", adjust: "复查建议调整" };
const prior = ref({});
const stats = ref(null), anchor = ref(null), source = ref(null);
const term = ref(""), directoryTerm = ref(""), number = ref(1), more = ref(false);
const draft = ref({}), applied = ref({});
const appliedLabel = computed(() => {
  const { person, className, capability, requested } = applied.value;
  return [person, className, names[capability], requested === undefined ? "" : requested ? "增加" : "交回"].filter(Boolean).join(" · ");
});

/** @param {number} index 目标页。 @param {string} text 已确认的搜索条件。 @returns {Promise<void>} 清除原成员意见后再请求，成员变更不能沿用快照。 */
async function directory(index, text) {
  reset();
  people.value = [];
  pageId.value = person.value = "";
  info.value = null;
  number.value = index;
  directoryTerm.value = text;
  more.value = false;
  const data = await send("directory", { term: text, page: index });
  people.value = data.people;
  more.value = data.more;
}
/** @param {number} index 页号。 @param {string} text 姓名片段或 #标识。 @returns {void} 显式搜索。 */
function search(index, text) { run(() => directory(index, text)); }
/** @param {string} tab 申请或复查。 @param {string} key 汇总条件。 @returns {void} 按概览的同一口径查看首屏。 */
function drill(tab, key) {
  run(async () => { clear(); mode.value = tab; filter.value = key; await list(1); });
}
/** @returns {void} 仅采纳明确应用的组合条件。 */
function apply() {
  const { person, className, capability, direction } = draft.value;
  applied.value = { ...(admin && person ? { person } : {}), ...(className ? { className } : {}),
    ...(cases.value && capability ? { capability } : {}), ...(cases.value && direction ? { requested: direction === "add" } : {}) };
  refresh(1);
}
/** @returns {void} 清空状态和额外筛选。 */
function clearFilter() { draft.value = {}; filter.value = "all"; apply(); }
/** @param {number} index 轨迹页码。 @returns {void} 仅核对当前企业的成员与页面。 */
function loadTrail(index) {
  run(async () => {
    rows.value = null;
    page.value = index;
    rows.value = await send("timeline", { person: anchor.value.person, pageId: anchor.value.page_id, page: index });
  });
}
/** @param {object} row 已授权的清单行。 @returns {void} 记住分页与筛选，不保留旧核对结论和处理意见。 */
function trail(row) {
  source.value = { mode: mode.value, page: page.value };
  anchor.value = row;
  mode.value = "timeline";
  prior.value = {};
  comments.value = {};
  checked.value = {};
  loadTrail(1);
}
/** @returns {void} 以原条件从服务端重新加载清单。 */
function back() { mode.value = source.value.mode; anchor.value = null; refresh(source.value.page); }
/** @returns {void} 下载当前展示页的结构化审计字段，排除自由文本与权限快照。 */
function download() {
  const columns = ["单号", "成员标识", "页面标识", "业务表", "登记时间 UTC", ...(cases.value ?
    ["操作", "方向", "状态", "办理人", "决定时间 UTC", "核验人", "结束时间 UTC"] : ["复查人", "结论", "到期 UTC", "是否最新"])];
  const values = rows.value.items.map((row) => [row.id, row.person, row.page_id, row.class_name, row.created_at, ...(cases.value ?
    [names[row.capability], row.requested ? "增加" : "交回", states[row.state], row.reviewer, row.decided_at, row.verified_by, row.finished_at] :
    [row.reviewer, events[row.decision], row.due_at, Number(row.version_rank) === 1 ? "是" : "否"])]);
  new CsvSheet(columns, values).download((cases.value ? "变更办理" : "复查台账") + "-第" + page.value + "页.csv");
}
/** @param {object} row 选中复查。 @returns {void} 从服务端获取相邻两次快照的增减，旧数据无上次登记时明确提示。 */
function previous(row) {
  run(async () => {
    delete prior.value[row.id];
    const { previous: d } = await send("previous", { id: row.id });
    if (!d) { prior.value[row.id] = "这是首次登记"; return; }
    const diff = [d.target && "业务表变化", d.role && "岗位变化", d.scope && "组织范围变化",
      ...d.gained.map((key) => "增加" + names[key]), ...d.lost.map((key) => "失去" + names[key])].filter(Boolean);
    prior.value[row.id] = "相比上次 " + time(d.at) + " · " + events[d.from] + " → " + events[d.to] + " · " + (diff.join("、") || "授权未变化");
  });
}
/** @param {object} row 历史登记或申请。 @returns {void} 用在线状态发起新复查，禁止页面改绑后沿用旧目标，不复制既有结论。 */
function renew(row) {
  run(async () => {
    const fresh = await send("inspect", { person: row.person, pageId: row.page_id });
    if (fresh.className !== row.class_name) { error.value = "页面目标已改变，请重新选择"; return; }
    const assigned = await send("pages", { person: row.person });
    clear();
    mode.value = "inspect";
    term.value = directoryTerm.value = "#" + row.person;
    people.value = [{ name: row.memberName, id: row.person }];
    person.value = row.person;
    pageId.value = row.page_id;
    info.value = assigned;
    snapshot.value = fresh;
  });
}

/** @param {boolean} wanted 是否获取。 @param {string} key 写权限。 @returns {string} 变更方向与权限。 */
function intent(wanted, key) { return (wanted ? "申请增加" : "申请交回") + names[key] + "权"; }
/** @param {string} value ISO 时间。 @returns {string} 本机时间。 */
function time(value) { return new Date(value).toLocaleString("zh-CN"); }
/** @param {object} current 服务端核验结果。 @returns {string} 区分空范围和没有组织列。 */
function describe(current) {
  const scope = current.areas === null ? "未按组织划分" : "有效组织 " + current.areas.length + " 个";
  return "岗位 " + current.roleId + " · " + current.actions.map((key) => names[key]).join("、") + " · " + scope;
}
/** @param {string} action 固定动作。 @param {object} [data] 用户明确选择的目标。 @returns {Promise<object>} 失败不回落到本地身份。 */
function send(action, data = {}) { return request({ method: "POST", url: "/access", data: { ...data, action }, timeout: 12000 }); }
/** @param {Function} fn 单次任务。 @returns {Promise<void>} 避免写重试与重复点击。 */
async function run(fn) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try { await fn(); }
  catch (e) {
    error.value = [400, 409].includes(e.status) ? e.message : "无法确认结果。请核对成员状态、页面和权限，重新载入后再试。";
  } finally { busy.value = false; }
}
/** @returns {void} 切换目标时清除旧快照和处理意见。 */
function reset() {
  snapshot.value = diff.value = null;
  revision.value = 0;
  reason.value = "";
  capability.value = "edit";
  days.value = 90;
  decision.value = "retain";
}
/** @returns {void} 清除上次操作，禁止跨页复用意见。 */
function clear() {
  reset();
  anchor.value = source.value = stats.value = null;
  term.value = directoryTerm.value = "";
  draft.value = {};
  applied.value = {};
  number.value = 1;
  more.value = false;
  people.value = [];
  info.value = rows.value = null;
  error.value = pageId.value = person.value = "";
  comments.value = {};
  prior.value = {};
  checked.value = {};
  filter.value = "all";
  page.value = 1;
}
/** @param {number} index 列表页数。 @returns {Promise<void>} 读回服务器状态，失败不展示旧的确认结果。 */
async function list(index) {
  rows.value = null;
  comments.value = {};
  prior.value = {};
  checked.value = {};
  page.value = index;
  rows.value = await send(mode.value, { ...applied.value, filter: filter.value, page: index });
}
/** @param {string} key 标签。 @returns {void} 按需加载当前入口。 */
function switchTo(key) {
  run(async () => {
    clear();
    mode.value = key;
    if (key === "backlog") stats.value = await send("backlog");
    else if (key !== "inspect") await list(1);
    else if (admin) await directory(1, "");
    else info.value = await send("pages");
  });
}
/** @returns {void} 只在点击时查询。 */
function open() { shown.value = true; switchTo("inspect"); }
/** @param {number} index 页号。 @returns {void} 重新核验列表。 */
function refresh(index) { run(() => list(index)); }
/** @returns {void} 按所选成员重查已分配业务页。 */
function choose() {
  reset();
  pageId.value = "";
  info.value = null;
  run(async () => { info.value = await send("pages", { person: person.value }); });
}
/** @returns {object} 成员不能指定目标用户。 */
function target() { return { pageId: pageId.value, ...(admin ? { person: person.value } : {}) }; }
/** @returns {void} 以现行权限替换旧结果。 */
function check() {
  reset();
  if (admin) run(async () => { snapshot.value = await send("inspect", target()); });
  else remember("comparison");
}
/** @param {string} action 个人基准操作。 @returns {void} 只保存本人已看到且仍生效的快照，冲突后需重新检查。 */
function remember(action) {
  run(async () => {
    const data = await send(action, { ...target(), expected: snapshot.value, revision: revision.value });
    snapshot.value = data.current;
    diff.value = data.diff;
    revision.value = data.revision;
  });
}
/** @returns {void} 快照随决定一并提交，服务端重查并拒绝不一致。 */
function submit() {
  run(async () => {
    const base = { ...target(), expected: snapshot.value, note: reason.value };
    if (admin) await send("certify", { ...base, decision: decision.value, days: days.value });
    else await send("submit", { ...base, capability: capability.value });
    clear();
    mode.value = admin ? "certificates" : "cases";
    if (admin) filter.value = "history";
    await list(1);
  });
}
/** @param {object} row 选中记录。 @returns {void} 清除上次比对，撤权时不沿用旧结果。 */
function compare(row) {
  run(async () => {
    delete checked.value[row.id];
    checked.value[row.id] = cases.value ? { current: await send("inspect", { person: row.person, pageId: row.page_id }) } :
      await send("recheck", { id: row.id });
  });
}
/** @param {string} action 办理动作。 @param {object} row 选中记录。 @returns {void} 确认后提交，不授予权限。 */
function act(action, row) {
  run(async () => {
    const note = comments.value[row.id];
    if (admin && !note?.trim()) { error.value = "请先填写办理说明"; return; }
    try {
      await ElMessageBox.confirm(`${row.memberName || "本人"}（${row.person}）· ${row.pageName || row.class_name} · ${intent(row.requested, row.capability)} → ${states[action]}。此操作不改变授权。`,
        "确认办理", { confirmButtonText: "确认办理", cancelButtonText: "返回" });
    } catch { return; }
    await send(action, { id: row.id, note });
    filter.value = "all";
    await list(1);
  });
}
</script>
<style scoped lang="scss">
.access__cards, .access__grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit,minmax(min(100%,145px),1fr)); margin: 8px 0; }
.access__cards button { border: 1px solid var(--el-border-color); border-radius: 10px; padding: 12px; cursor: pointer; color: inherit; background: var(--el-fill-color-light); font: inherit; }
.access__cards strong { display: block; font-size: 1.6rem; color: var(--el-color-primary); }
.access__cards button:focus-visible { outline: 2px solid var(--el-color-primary); }
.access details { min-width: 0; }
.access summary { padding: 5px 0; }
.access { display: grid; gap: 12px; overflow-wrap: anywhere; line-height: 1.55; min-width: 0; }
.access :is(fieldset, article) { display: grid; gap: 10px; min-width: 0; margin: 0; padding: 0; border: 0; }
.access article { padding: 12px; border: 1px solid var(--el-border-color); border-radius: 10px; }
.access p { margin: 0; }
.access summary { cursor: pointer; color: var(--el-color-primary); }
.access [role="alert"] { color: var(--el-color-danger); position: sticky; top: 0; background: var(--el-bg-color); z-index: 2; }
.access__bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.access .el-button { margin: 0; }
.access label { display: grid; min-width: 0; gap: 4px; }
.access :is(input, select) { min-width: 0; width: 100%; max-width: 100%; box-sizing: border-box; color: inherit; background: var(--el-bg-color); border: 1px solid var(--el-border-color); padding: 8px; border-radius: 6px; }
.access__compare { background: var(--el-fill-color-light); padding: 10px; border-radius: 8px; }
</style>
