# ESTempTool

这是一个面向 Elasticsearch template 管理的轻量后端服务，解决的核心问题是：

- template 没有版本管理，改错后无法快速回退
- 每次变更缺少登记和审计记录
- 想每天自动比对 ES 当前 template，发现变更后自动留痕

当前交付的是一个零外部依赖的 MVP，适合先验证流程，再逐步接前端、数据库和权限体系。

## MVP 功能

- 提供浏览器 Web 控制台
- 在页面中配置 Elasticsearch 地址和认证信息
- 自动拉取 ES 中的 composable template 和 legacy template
- 启动时自动同步一次
- 按固定周期自动比对并保存快照，默认每 24 小时一次
- 如果 template 内容发生变化，自动生成一个新版本
- 保存变更摘要和审计日志
- 提供按历史版本回退到 ES 的接口

## 项目结构

```text
src/
  config.js                  配置读取
  server.js                  HTTP 服务入口
  utils.js                   通用工具
  storage/repository.js      本地 JSON 存储
  services/es-client.js      Elasticsearch 调用封装
  services/template-service.js  同步、比对、回退核心逻辑
public/
  index.html                 Web 控制台页面
  app.js                     前端交互逻辑
  styles.css                 页面样式
test/
  template-service.test.js   基础单测
  repository.test.js         配置存储单测
```

## 安装与运行

这个项目是一个 Node.js 后端服务，不需要传统意义上的“编译”。

准备环境：

- 安装 Node.js 18 或更高版本
- 在项目根目录执行依赖安装命令：

```bash
npm install
```

开发模式启动：

```bash
npm run dev
```

正式运行：

```bash
npm start
```

启动后直接在浏览器访问：

```text
http://127.0.0.1:3100
```

## Docker 打包与生产运行

如果生产环境不准备单独安装 Node.js，可以直接把项目打包成 Docker 镜像。

### 1. 构建镜像

在项目根目录执行：

```bash
cd /Users/linaidong/Documents/estemp-tool
docker build -t estemp-tool:0.1.0 .
```

### 2. 导出镜像文件

如果你需要把镜像拷贝到别的生产服务器，可以导出成 tar：

```bash
docker save -o estemp-tool_0.1.0.tar estemp-tool:0.1.0
```

目标服务器上再导入：

```bash
docker load -i estemp-tool_0.1.0.tar
```

### 3. 生产运行命令

建议先在宿主机准备一个持久化目录：

```bash
mkdir -p /opt/estemp-tool/data
```

然后启动容器：

```bash
docker run -d \
  --name estemp-tool \
  --restart unless-stopped \
  -p 3100:3100 \
  -v /opt/estemp-tool/data:/app/data \
  estemp-tool:0.1.0
```

这条命令的含义是：

- `-p 3100:3100`：把容器里的 Web 服务暴露到宿主机 `3100` 端口
- `-v /opt/estemp-tool/data:/app/data`：把本地数据目录映射出来，保证配置、历史版本和审计日志不会因为容器重建而丢失
- `--restart unless-stopped`：机器重启后自动拉起容器

如果你更喜欢 `docker compose`，也可以直接使用项目里的生产配置文件：

```bash
mkdir -p /opt/estemp-tool/data
docker compose -f docker-compose-prod.yml up -d
```

对应文件：

- `docker-compose-prod.yml`

### 4. 启动后访问

浏览器打开：

```text
http://服务器IP:3100
```

第一次进入后，你可以直接在 Web 页面里配置：

- ES 地址
- API Key 或用户名密码
- 自动同步开关
- 自动同步周期

这些配置会保存在映射出来的数据目录中。

### 5. 常用运维命令

查看日志：

```bash
docker logs -f estemp-tool
```

停止容器：

```bash
docker stop estemp-tool
```

启动已存在容器：

```bash
docker start estemp-tool
```

删除容器：

```bash
docker rm -f estemp-tool
```

查看健康状态：

```bash
docker ps
```

如果状态列里显示 `healthy`，说明服务和健康检查都正常。

## Web 页面怎么用

1. 打开首页，在左侧填写 ES 地址。
2. 如果 ES 需要认证，可以继续填写 API Key 或用户名密码。
3. 点击“保存配置”。
4. 点击“立即同步”，把当前 ES 中的 template 拉到本地。
5. 在中间列表选择某个 template。
6. 在右侧历史版本区域点击某个历史版本。
7. 确认内容后，点击“回退为这个版本”，系统会把该历史版本重新写回 ES。

页面会同时展示：

- 选中的历史版本内容
- 每个版本的创建时间、变更摘要、来源和操作者
- 自动同步开关与同步周期

## 用 Docker Desktop 启动本地 Elasticsearch 做测试

如果你本机已经安装了 Docker Desktop，可以直接在项目根目录执行：

```bash
docker compose -f docker-compose-estest.yml up -d
```

这个测试配置会把 Elasticsearch 数据映射到项目目录下的 `./docker-data/esdata`，这样即使容器删掉，测试数据通常也还会保留。

查看 ES 是否已经正常启动：

```bash
docker compose -f docker-compose-estest.yml ps
curl http://localhost:9200
```

看到返回的 JSON 信息后，再启动本项目：

```bash
npm install
ES_BASE_URL=http://localhost:9200 AUTO_SYNC_MINUTES=5 npm start
```

测试环境如果你想更快看到效果，可以先用 `AUTO_SYNC_MINUTES=5`，表示每 5 分钟自动同步一次。

手动创建一个测试 template：

```bash
curl -X PUT http://localhost:9200/_index_template/test-template \
  -H "Content-Type: application/json" \
  -d '{
    "index_patterns": ["test-*"],
    "template": {
      "settings": {
        "number_of_shards": 1
      }
    }
  }'
```

然后触发项目同步：

```bash
curl -X POST http://127.0.0.1:3100/api/sync
curl http://127.0.0.1:3100/api/templates
```

测试完成后停止 ES：

```bash
docker compose -f docker-compose-estest.yml down
```

如果你希望直接用命令行启动，也可以这样运行：

```bash
PORT=3100 \
HOST=127.0.0.1 \
ES_BASE_URL=http://localhost:9200 \
ES_API_KEY=your_api_key \
AUTO_SYNC_ENABLED=true \
AUTO_SYNC_HOURS=24 \
node src/server.js
```

如果你使用用户名密码认证：

```bash
ES_BASE_URL=http://localhost:9200 \
ES_USERNAME=elastic \
ES_PASSWORD=your_password \
node src/server.js
```

## 可选环境变量

- `PORT`: 服务端口，默认 `3100`
- `HOST`: 监听地址，默认 `127.0.0.1`
- `DATA_DIR`: 本地数据目录，默认 `./data`
- `ES_BASE_URL`: Elasticsearch 地址
- `ES_API_KEY`: API Key 认证
- `ES_USERNAME`: Basic Auth 用户名
- `ES_PASSWORD`: Basic Auth 密码
- `AUTO_SYNC_ENABLED`: 是否开启自动同步，默认 `true`
- `AUTO_SYNC_MINUTES`: 自动同步间隔分钟数，适合测试环境；大于 `0` 时优先于小时配置
- `AUTO_SYNC_HOURS`: 自动同步间隔小时数，默认 `24`
- `MANAGED_TEMPLATE_NAMES`: 仅管理指定 template，多个逗号分隔
- `EXCLUDE_HIDDEN_TEMPLATES`: 是否跳过以 `.` 开头的系统 template，默认 `true`

## API

### 1. 手动触发同步

```bash
curl -X POST http://localhost:3100/api/sync
```

返回示例：

```json
{
  "checkedCount": 12,
  "changedCount": 2,
  "changes": [
    {
      "name": "logs-template",
      "type": "composable",
      "versionId": "1710000000000-ab12cd34",
      "changeSummary": "changed: template",
      "createdAt": "2026-03-24T03:00:00.000Z"
    }
  ]
}
```

### 2. 查看 template 列表

```bash
curl http://localhost:3100/api/templates
```

### 3. 查看单个 template 历史

```bash
curl http://localhost:3100/api/templates/logs-template
```

### 4. 查看审计日志

```bash
curl http://localhost:3100/api/audit-logs?limit=50
```

### 5. 回退到指定版本

```bash
curl -X POST http://localhost:3100/api/templates/logs-template/rollback \
  -H "Content-Type: application/json" \
  -d '{"versionId":"1710000000000-ab12cd34"}'
```

## 当前数据存储方式

MVP 阶段使用本地文件保存状态：

- `data/state.json`

里面包括：

- template 基本信息
- 每个 template 的多个历史版本
- 每次同步与回退的审计日志

## 推荐的后续演进

如果这套系统要正式在生产内网落地，建议下一步按下面方向升级：

1. 把本地 JSON 存储替换成 MySQL 或 PostgreSQL。
2. 接一个前端页面，支持按 template 名称检索、查看 JSON diff、点选回退。
3. 增加 RBAC 权限控制，限制谁可以执行回退。
4. 增加 webhook、企业微信、钉钉或邮件通知。
5. 对接 Git，把 template 版本同步到仓库，形成更清晰的审计链路。
6. 支持“先审批后回退”的流程。

## 适合你的实际使用场景的建议架构

如果你的团队已经频繁遇到 template 改错、回退困难的问题，我建议最终采用下面这套模式：

1. ES 每日巡检同步到管理系统。
2. 管理系统把最新版本落库。
3. 发现变更时生成审计记录。
4. 关键 template 变更发通知。
5. 回退时先选历史版本，再由系统调用 ES API 执行恢复。

这样即使别人直接在 ES 里手工修改了 template，也能在第二天或下一个同步周期被识别出来。
