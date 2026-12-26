import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { createServer as createViteServer } from "vite";

/**
 * 在干净进程中验证开发代理边界和浏览器配置白名单。只访问回环随机端口。
 * @returns {Promise<void>} 失败抛出断言或服务器错误，最终关闭临时服务。
 */
async function verifyProxy() {
  /** @param {import("node:http").IncomingMessage} req 测试请求。 @param {import("node:http").ServerResponse} res 回显方法与路径，无业务写入。 @returns {void} */
  const upstream = createServer((req, res) => { res.end(`${req.method} ${req.url}`); });
  let server;
  try {
    upstream.listen(0, "127.0.0.1");
    await once(upstream, "listening");
    process.env.VUE_APP_API_PROXY_TARGET = `http://127.0.0.1:${upstream.address().port}`;
    process.env.VITE_UNLISTED = "not-browser-config";
    process.env.VUE_APP_UNLISTED = "not-browser-config";
    server = await createViteServer({
      server: { host: "127.0.0.1", port: 0, hmr: false },
      optimizeDeps: { noDiscovery: true },
    });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    assert.equal((await fetch(`${origin}/api/health?id=page`, { method: "POST" }).then((res) => res.text())), "POST /api/health?id=page");
    const page = await fetch(`${origin}/apiary/list`, { headers: { Accept: "text/html" } });
    assert.match(await page.text(), /src="\/src\/main\.js"/);
    assert.equal(server.config.env.VITE_UNLISTED, undefined);
    assert.equal(server.config.env.VUE_APP_UNLISTED, undefined);
    assert.equal(server.config.define["process.env.VUE_APP_API_PROXY_TARGET"], undefined);
    assert.equal(server.config.define["process.env"], undefined);
    assert.equal(server.config.define["process.env.VUE_APP_UNLISTED"], undefined);
    console.log("PASS 开发代理只匹配 /api，保留请求方法和查询，未列出的环境变量不会注入浏览器");
  } finally {
    await server?.close();
    upstream.close();
  }
}

/**
 * 检查生产入口、静态服务器、运行时配置顺序及拆分资源。
 * @returns {Promise<void>} 读取构建产物，缺文件、入口错误或 source map 泄漏时抛错。
 */
async function verifyBuild() {
  const html = await readFile("dist/index.html", "utf8");
  const config = html.indexOf('src="/config.js"');
  const entry = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(config >= 0 && entry && config < entry.index);
  for (const file of ["dist/config.js", "dist/app.js", `dist${entry[1]}`]) {
    assert.ok((await readFile(file)).length);
  }
  const assets = await readdir("dist/assets");
  assert.ok(!assets.some((name) => name.endsWith(".map")));
  assert.ok(assets.some((name) => /^CameraPlayer-.*\.js$/.test(name)));
  console.log("PASS 生产构建先读取运行时配置，保留静态入口和独立视频包，不输出 source map");
}

await verifyBuild();
await verifyProxy();
