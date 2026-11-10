# 通用功能与界面质量记录

验证日期：2026-11-10。

- 修复 null 记录编辑/预览、Date 编码、Pointer 清空、数值 0/false 展示及空日期误显示当前时间。
- 修复筛选旧页码、重置旧引用、慢请求覆盖新结果、末页删除、失败伪造空数据、重复提交、导出 500 条截断及旧勾选残留。
- 修复恢复会话后的业务错误/临时 503 导致误退出；仅明确的未认证结果会清理会话。
- 统一页面标题和中文 Schema 别名、表单/筛选/弹窗/通知令牌，多行编辑使用网格；验证桌面、390px 手机、短屏、深色偏好及横纵布局。
- 动态页面改为异步加载，首屏入口从约 2.84 MiB 降到 1.65 MiB。构建仍有个别大包及 Browserslist 数据库过期提示。

`npm run test:regression`、`npm run security:check`、`npm run build` 和 `npm run audit:prod` 通过，生产依赖审计为 0 漏洞。

配套后端的 `npm run test:admin-ui` 使用内存 API 验证真实浏览器交互、失败和竞态。`npm run test:integration` 使用新建临时 PostgreSQL/Parse/BFF 验证真实登录、安全边界、持久化及 11 个页面加载；开启 `ADMIN_TEST_FULL_DOMAIN=1` 后协同三轮 216 项、摄像头接口 14 组通过。部署前仍应验收实际摄像头硬件和 ONLYOFFICE 在线编辑。

后端仓库同时修复了通用记录新增以及退出后旧 Cookie 可重放的问题，见 [配套后端完整质量报告](https://github.com/shumian916210547/admin_server/blob/master/docs/ADMIN_QUALITY_REPORT.md)。测试只使用随机账号和隔离存储，不提交截图、构建产物或真实凭据。
