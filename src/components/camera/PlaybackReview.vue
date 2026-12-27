<template>
  <section v-if="end > 0" class="clip" aria-label="本地录像复看">
    <div class="clip__row">
      <strong>本地复看</strong>
      <span>当前 {{ current.toFixed(1) }} / {{ end.toFixed(1) }} 秒</span>
      <label>定位秒数 <input type="number" v-model.number="target" min="0" :max="end" step="0.1" @keydown.enter.prevent="seek(target)" /></label>
      <el-button size="small" @click="seek(target)">定位并暂停</el-button>
    </div>
    <div class="clip__row">
      <label>起点秒数 <input type="number" v-model.number="start" min="0" :max="end" step="0.1" :disabled="loop" /></label>
      <label>终点秒数 <input type="number" v-model.number="stop" min="0" :max="end" step="0.1" :disabled="loop" /></label>
      <el-button size="small" :aria-pressed="loop" @click="toggle">{{ loop ? '结束循环' : '循环回放' }}</el-button>
    </div>
    <div class="clip__row">
      <label>标记名称 <input v-model="label" maxlength="32" @keydown.enter.prevent="mark" /></label>
      <el-button size="small" @click="mark">标记此刻</el-button>
      <small>最多 12 处，仅当前窗口保留。精度受视频编码和浏览器影响。</small>
    </div>
    <p role="status">{{ message }}</p>
    <ol v-if="points.length" aria-label="复看标记">
      <li class="clip__row" v-for="item in points" :key="item.at">
        <button type="button" @click="seek(item.at)">{{ item.name }} · {{ item.at.toFixed(1) }} 秒</button>
        <el-button size="small" :aria-label="'移除标记 ' + item.name" @click="points = points.filter(point => point !== item)">移除</el-button>
      </li>
    </ol>
  </section>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref } from "vue";
const props = defineProps({ video: { type: Object, required: true } });
const end = ref(0);
const current = ref(0);
const target = ref("");
const label = ref("");
const points = ref([]);
const message = ref("");
const start = ref("");
const stop = ref("");
const loop = ref(false);
let attempt = 0;

/** @returns {void} 原生录像元数据可读后启用相对秒数定位，未知时长时隐藏。 */
function duration() {
  const seconds = props.video.duration;
  end.value = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

/** @param {number} value 输入秒或标记秒。 @returns {void} 校验后退出循环并在指定位暂停，非法输入保留原播放进度。 */
function seek(value) {
  if (!Number.isFinite(value) || value < 0 || value >= end.value) {
    message.value = "请输入从零开始、小于录像时长的秒数";
    return;
  }
  attempt++;
  loop.value = false;
  props.video.pause();
  props.video.currentTime = value;
  message.value = "已请求定位到 " + value.toFixed(1) + " 秒";
}

/** @returns {void} 为当前帧附近的位置添加会话内标记，禁止空名和同一时刻重复，按时间排序。不上传。 */
function mark() {
  const at = Math.floor(props.video.currentTime * 10) / 10;
  const name = label.value.trim();
  if (!name || !Number.isFinite(at) || at >= end.value) message.value = "请填写名称并选择结束前的时刻";
  else if (points.value.length >= 12) message.value = "标记已满，请先移除不再需要的标记";
  else if (points.value.some(item => item.at === at)) message.value = "此刻已有标记";
  else {
    points.value = [...points.value, { at, name }].sort((a,b) => a.at - b.at);
    label.value = "";
    message.value = "已标记 " + name;
  }
}

/** @returns {Promise<void>} 从循环起点开始播放。浏览器拒绝播放时显式停止循环，忽略已退出的播放请求。 */
async function replay() {
  const ticket = ++attempt;
  try {
    props.video.currentTime = start.value;
    await props.video.play();
  } catch {
    if (ticket === attempt) {
      loop.value = false;
      message.value = "循环播放受阻，请在视频中手动播放后重试";
    }
  }
}

/** @returns {void} 校验最短半秒的回放区间，显式启停，不改变录像或创建后端会话。 */
function toggle() {
  if (loop.value) {
    attempt++;
    loop.value = false;
    message.value = "已结束循环";
  } else if (!Number.isFinite(start.value) || !Number.isFinite(stop.value) ||
      start.value < 0 || stop.value > end.value || stop.value - start.value < 0.5) {
    message.value = "请在录像内选择至少 0.5 秒的区间";
  } else {
    message.value = "正在循环复看";
    loop.value = true;
    void replay();
  }
}

/** @returns {void} 以媒体事件驱动循环，用户主动暂停时不抢回控制权。 */
function tick() {
  const media = props.video;
  current.value = media.currentTime;
  if (loop.value && !media.seeking && (media.ended || (!media.paused && current.value >= stop.value))) void replay();
}
onMounted(() => {
  duration();
  props.video.addEventListener("durationchange", duration);
  props.video.addEventListener("timeupdate", tick);
  props.video.addEventListener("ended", tick);
});
onBeforeUnmount(() => {
  attempt++;
  loop.value = false;
  props.video.removeEventListener("durationchange", duration);
  props.video.removeEventListener("timeupdate", tick);
  props.video.removeEventListener("ended", tick);
});
</script>

<style scoped lang="scss">
.clip {
  display: grid;
  gap: var(--app-space-sm);
  color: var(--el-text-color-primary);
  font-size: var(--el-font-size-small);
  overflow-wrap: anywhere;
  input { width: 8em; }
  input, button:not(.el-button) {
    max-width: 100%;
    padding: 5px;
    background: var(--el-bg-color);
    color: inherit;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius);
  }
  button { cursor: pointer; }
  &__row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  ol, p { margin: 0; padding: 0; }
  ol { max-height: 24vh; overflow: auto; }
}
</style>
