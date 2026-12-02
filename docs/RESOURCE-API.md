# 本机资源快照 API v1

服务器资源监控器桌面版从 v1.0.5 起在运行期间提供 `GET http://127.0.0.1:17654/api/v1/snapshot`。请求读取监控器现有的内存缓存。应用原有的采集频率不受调用影响，调用不会发起 SSH 连接。每个响应包含当前配置中的全部服务器，顺序与配置中的服务器清单一致。

## 鉴权与调用

请求需要 `Authorization: Bearer <token>`。桌面应用首次启动时生成令牌，保存在现有配置目录的 `api-token` 文件中。

| 系统 | 令牌路径 |
| --- | --- |
| macOS | `~/Library/Application Support/ServerResourceMonitorDesktop/api-token` |
| Windows | `%APPDATA%\ServerResourceMonitorDesktop\api-token` |
| Linux | `${XDG_CONFIG_HOME:-$HOME/.config}/ServerResourceMonitorDesktop/api-token` |

客户端读取文件时去掉首尾空白。macOS/Linux 文件权限为 `0600`，Windows 继承用户配置目录的权限。令牌正常重启后保持不变。要重置令牌，退出应用，删除该文件，再启动应用并让客户端重新读取文件。令牌只用于访问快照，应避免记录或分享。

macOS 调用示例，可将令牌路径替换为实际系统路径。

```sh
printf 'Authorization: Bearer %s\n' "$(cat "$HOME/Library/Application Support/ServerResourceMonitorDesktop/api-token")" |
  curl --noproxy 127.0.0.1 -fsS --header @- http://127.0.0.1:17654/api/v1/snapshot
```

使用字面地址 `127.0.0.1` 并绕过 HTTP 代理。监听仅限 IPv4 回环地址，服务拒绝带 `Origin` 的请求及不匹配的 `Host`。响应禁止缓存。API 在应用关闭时停止。如果端口已占用或令牌文件不可用，应用继续监控并向 stderr 记录 API 启动错误。解决端口冲突或令牌文件问题后需重启应用。

## 响应契约

成功响应为 HTTP 200 和 UTF-8 JSON。响应顶层包含 `schemaVersion`（整数 `1`）、`generatedAt`（响应生成时间）、`staleAfterMs`（整数 `25000`）、`paused`（全局暂停布尔值）及 `servers`（数组）。无配置服务器时数组为空。所有时间均为 ISO 8601 UTC。

每台服务器的字段如下。

| 字段 | 含义 |
| --- | --- |
| `id` | SSH 别名，或直接连接的持久 ID。 |
| `hostname` | 最近成功采样返回的 Linux 主机名，未取得时为 `null`。 |
| `status` | `pending` 表示等待首次采样，`online` 表示最近一次完成的采集成功，`failed` 表示最近一次采集失败，`paused` 表示全局或单台暂停，优先于其他状态。 |
| `sampledAt` | 客户端接收该服务器最近一次成功采样的时间，从未成功时为 `null`。 |
| `ageMs` | 从 `sampledAt` 到 `generatedAt` 的毫秒数，从未成功时为 `null`。 |
| `freshness` | `fresh` 表示在线且采样年龄不足 25 秒，`stale` 表示有缓存且已暂停、已失败或年龄达到 25 秒，`unavailable` 表示没有成功采样。使用当前数值时，请以 `freshness` 为准。 |
| `automaticRetryBlocked` | 应用因认证、主机密钥或凭据问题暂停自动重试时为 `true`。 |
| `cpu` | `percent` 为总使用率，`logicalCores` 为逻辑核数量，`cores` 是逐核 `{id, percent}` 数组，`loadAverage` 为 1、5、15 分钟负载。 |
| `memory` | `totalBytes`、`usedBytes`（总量减 MemAvailable）及 `percent`。 |
| `gpus` | 逐卡数组，每项含 `index`、`uuid`、`name`、`utilizationPercent`、`memoryUsedMiB`、`memoryTotalMiB`、`temperatureC`、`powerWatts`、`powerLimitWatts`。应用的 GPU 显示合并设置不影响返回值。 |
| `processes` | 可见的 NVIDIA GPU 计算进程数组，每项含 `gpuUuid`、`pid`、`user`（有效用户）、`name`（可执行文件名）及 `gpuMemoryMiB`。范围取决于驱动和采集用户权限。 |

采集中保留上一条成功采样。暂停前已提交的全局采集还可能结束。尚无成功采样时，指标组为 `null`。GPU 和进程查询独立，查询不可用时对应数组为 `null`，查询成功且无行时为 `[]`。单个无法取得的指标为 `null`。百分比以 0–100 表示。接口不返回 SSH 配置、连接账号密码、主机密钥、原始诊断日志或进程命令行。

错误响应包含 `error`，其取值如下。应用未运行或监听失败时，客户端会收到连接错误。

| HTTP | `error` |
| --- | --- |
| 401 | `unauthorized`，需要有效令牌。 |
| 403 | `local_access_only`，检查请求目标和 `Origin`。 |
| 404 | `not_found`，检查路径。 |
| 405 | `method_not_allowed`，该路径仅接受 GET。 |
| 503 | `configuration_unavailable`，应用未能加载服务器配置。 |

允许在 v1 响应中增补字段，客户端应容忍未知字段。破坏兼容性的变更使用新版本路径。
