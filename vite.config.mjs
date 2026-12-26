import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";

/**
 * 保留历史前端配置白名单，代理目标只交给开发服务器，禁止整包注入环境变量。
 * @param {import("vite").ConfigEnv} options 必填，mode 对应当前开发或生产环境。
 * @returns {import("vite").UserConfig} 读取项目环境文件后生成配置，配置非法时启动失败。
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), "VUE_APP_");
  return {
    plugins: [vue()],
    envPrefix: [],
    define: {
      "process.env.BASE_URL": JSON.stringify("/"),
      "process.env.VUE_APP_API_BASE": JSON.stringify(env.VUE_APP_API_BASE || "/api"),
      "process.env.VUE_APP_DASHBOARD_URL": JSON.stringify(env.VUE_APP_DASHBOARD_URL || ""),
      "process.env.VUE_APP_MAP_KEY": JSON.stringify(env.VUE_APP_MAP_KEY || ""),
      "process.env.VUE_APP_SKIP_VERIFY_ROUTE": JSON.stringify(env.VUE_APP_SKIP_VERIFY_ROUTE || ""),
    },
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
      extensions: [".mjs", ".js", ".ts", ".jsx", ".tsx", ".json", ".vue"],
    },
    server: {
      host: "localhost",
      port: 4200,
      strictPort: true,
      proxy: {
        "^/api(?:/|\\?|$)": {
          target: env.VUE_APP_API_PROXY_TARGET || "http://localhost:3000",
          changeOrigin: true,
        },
      },
    },
    build: { sourcemap: false },
  };
});
