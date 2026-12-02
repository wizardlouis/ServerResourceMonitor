## 本机资源快照 API

- 新增带令牌鉴权的本机只读接口 `GET http://127.0.0.1:17654/api/v1/snapshot`。返回全部已配置服务器的采样时间、在线／暂停／失败状态和数据新鲜度，以及 CPU、内存、逐卡 GPU 和可见的 GPU 计算进程指标。
- 从应用现有采集缓存读取数据，不增加 SSH 轮询。GPU 或进程查询不可用时明确返回 `null`。接口不返回 SSH 连接凭据。
- [访问方式和响应契约](https://github.com/wizardlouis/ServerResourceMonitor/blob/v1.0.5/docs/RESOURCE-API.md)

提供 macOS Apple Silicon / Intel、Windows x64、Linux x64 安装包。
