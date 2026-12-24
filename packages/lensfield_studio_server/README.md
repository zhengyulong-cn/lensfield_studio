# Lensfield Studio Server

## 绘图

服务启动时自动创建 `chart_drawings` 表，每个合约一行，`data` 为该合约所有周期的绘图 JSON 数组。独立的 `/api/v1/drawings/stream` WebSocket 使用工作台现有登录鉴权，支持按合约读取和保存快照，数据库提交后返回确认。备份数据库时一并备份该表。

## 交易记录与截图

服务启动时自动创建缺失的表。交易账户存储在 `trade_accounts` 中，交易记录通过 `trade_records.account_id` 关联 `trade_accounts.id`。接口使用工作台的登录鉴权，部署配置见 `docs/单用户登录功能设计.md`。

- `/api/v1/accounts` 管理交易账户。交易账号唯一，已有交易记录的账户不能直接删除。密码使用 Fernet 加密，接口不回传密码。编辑时省略 `password` 可保留原密码。
- 交易账户的 `is_default` 标记默认账户。首个账户自动成为默认账户，调用 `PUT /api/v1/accounts/{id}/default` 切换，删除默认账户后按 ID 选择剩余的第一个账户。已有数据库请在服务目录执行 `uv run python -m app.migrate_default_trade_account`，为现有账户添加字段并将 ID 最小的账户设为默认账户。迁移可重复执行，已有默认账户会保留。新建数据库无需迁移。
- 交易账户支持可选的账户资金 `capital` 和单品种波动比例 `volatility_ratio`，均为大于零、最多两位小数的数值。比例以百分数填写，例如 1 表示单品种波动 1% 对应账户资金波动 1%。已有数据库运行 `uv run python -m app.migrate_trade_account_settings` 添加这两列，已有记录默认留空；新建表无需运行。
- 默认在首次保存密码时生成服务目录下的 `.account.key`。也可在首次使用前将 `ACCOUNT_ENCRYPTION_KEY` 配置为有效的 Fernet 密钥。请将密钥与数据库分开保管并备份，迁移时沿用同一密钥。丢失或更换密钥会导致原密码无法解密。
- `/api/v1/accounts/{account_id}/trade-records` 管理该账户的交易记录。时间按北京时间存储，未平仓时平仓时间和价格均留空。手数为正整数，开平仓价格、手续费和操作盈亏使用 JSON 数字，最多两位小数。手续费和操作盈亏按整笔交易填写，系统不会自动扣减手续费。
- `POST /api/v1/accounts/{account_id}/trade-records/calibrate-profit` 接受 `{"ids": [1, 2]}`，按合约的最小波动单位和一手最小波动重算所选记录的操作盈亏。多单使用 `(平仓价 - 开仓价) / 最小波动单位 × 一手最小波动 × 手数`，空单取反，未平仓写入 0，结果保留两位小数且不扣手续费。返回已更新的 `updated` ID 列表和未处理的 `skipped` 原因；合约不存在、有多个匹配或缺少波动参数时跳过对应记录。支持不区分大小写的合约代码或 `交易所.合约代码`，并包含已到期合约。
- `POST /api/v1/uploads` 使用 multipart 表单，字段 `prefix` 指定功能目录，重复提交字段 `files` 批量上传。每批最多 12 个文件、合计 32 MB，单个最多 8 MB。前缀只能包含小写字母、数字及单个连接符 `-`、`_`。文件存入服务目录 `storage/{prefix}/`，以随机文件名保存；返回对象包含 `prefix`、`id`、原文件 `name` 和 `size`。通过 `GET /api/v1/uploads/{prefix}/{id}` 访问文件。
- 交易记录的 `screenshots` 按展示顺序保存上传返回的对象数组，每条最多 12 张。截图使用 `trade-records` 前缀，保存记录时校验文件存在及 PNG、JPEG、WebP 格式，图片最多 3200 万像素。移除截图或删除记录不会删除文件，上传后取消保存也会留下文件。备份和迁移数据库时需要同时备份 `storage` 目录，可按需清理不再引用的文件。
- 交易记录的 `tags` 保存标签字符串数组。已有数据库升级时，在服务目录执行 `uv run python -m app.migrate_trade_tags`，旧记录初始化为空数组。迁移可重复执行，新数据库无需迁移。

## 复盘日志

服务启动时自动创建复盘日志表 `review_journals`。每个日期对应一行，主键为 `day`。

- `GET /api/v1/review-journals` 返回已保存的日期。`GET /api/v1/review-journals/{day}` 读取指定日期的日志，尚未保存的日期返回空白文档。`day` 使用 `YYYY-MM-DD` 格式。
- `PUT /api/v1/review-journals/{day}` 保存整篇日志。`trade_ids` 是按展示顺序保存的交易记录 ID 数组（JSON），可跨账户关联。读取日志时展示交易记录的最新内容，跳过已删除的交易。重新读取并保存日志后，失效的 ID 会从数组中移除。解除关联不会修改原交易。
- 错过的机会 `missed` 和克制的操作 `restrained` 分别保存图文条目数组。每条至少填写文字说明 `description` 或提供截图 `images`，最多 12 张。通过公共上传接口使用 `review-journals` 前缀上传，文件保存在 `storage/review-journals/`。行为纪律 `discipline` 和复盘结论 `conclusion` 使用纯文本。

## 启动与行情服务

运行 `uv sync`，复制 `.env.example` 为 `.env` 后执行 `uv run python main.py`。默认监听 `127.0.0.1:8000`，健康检查为 `GET /health`，文档位于 `/docs`。

环境变量优先于项目目录下的 `.env`。`HOST`、`PORT` 和 `RELOAD` 由 `python main.py` 启动入口使用；直接运行 Uvicorn 时需使用其命令行参数设置监听地址。`/health` 仅检查应用能否响应，不检查外部服务。

日志输出到标准错误，级别由 `LOG_LEVEL` 控制。错误响应包含 `code` 和 `message`，校验错误额外包含 `details`；业务代码可抛出 `app.middlewares.exceptions.AppError`。

MySQL 和 Redis 的连接参数见 `.env.example`。在宿主机运行后端时，端口应与 Compose 映射到宿主机的端口一致；MySQL 用户和密码应与初始化容器时的配置一致。后端启动时会检查两个服务的连接，检查失败则启动失败；关闭时释放连接。RabbitMQ 仍为预留入口。

连接代码位于 `app/infrastructure`。FastAPI 路由可以通过 `Depends(get_mysql_session)` 获取独立的异步 SQLAlchemy session，通过 `Depends(get_redis)` 获取共享 Redis 客户端；依赖从 `app.infrastructure.dependencies` 导入。写入 MySQL 时需显式 `await session.commit()`；session 退出时会关闭并回滚未提交的事务。`GET /health` 只表示应用能够响应，并非数据库实时健康检查。

数据服务通过 `request.app.state.data_provider` 获取，调用 `get_kline_data(symbol, interval_seconds, data_length=200)` 返回 `list[KlineData]`。在 `.env` 中设置 `TQSDK_USERNAME` 和 `TQSDK_PASSWORD`；首次调用时才连接 TqSdk，应用关闭时释放连接。可通过 `source` 参数选择已注册的数据源，目前只注册了 `tqsdk`。

在数据管理页面点击“同步合约列表”调用 `POST /api/v1/futures/contracts/sync`，从天勤同步国内六家交易所未到期期货，每批最多查询 50 个合约。列表保存在 `future_instruments` 表，失败时保留原有数据；`GET /api/v1/futures/contracts` 从数据库读取已同步的未到期合约，包含 `symbol`、`exchange`、`contract` 和 `name`。首次部署执行 `uv run python -m app.init_db` 建表后需手动同步。这里“活跃”指同步时未到期，不按成交量或持仓量筛选，状态需重新同步才能更新。

该方法是阻塞调用，在异步路由中请使用 `await run_in_threadpool(provider.get_kline_data, symbol, interval_seconds, data_length)`。返回值是快照，当前没有持续驱动行情更新的订阅循环，不保证重复调用取得实时行情。独立脚本可自行创建 `DataProvider()` 并在使用结束后调用 `close()`。

`KlineData.date_time` 为带 `+08:00` 时区的周期结束时间，计算方式是 TqSdk 的 K 线起点加周期秒数；例如 14:55 的 5 分钟线标为 15:00。这个时间是按自然时间计算的周期结束点，不含交易所日历处理；遇到交易间歇、夜盘收盘、日线或其他不满一个自然周期的 K 线时，不保证等于实际交易收盘时间。

期货 K 线接口为 `GET /api/v1/futures/kline?symbol=SHFE.cu2501&interval_seconds=300&data_length=200`，返回 `KlineData` 数组。

首次部署可运行 `uv run python -m app.init_db` 创建 `future_klines_5m` 表。前端「数据管理」按合约和条数手动同步最近的 5 分钟 K 线，使用 `get_kline_serial`，最多请求 10000 根，不能指定历史时间范围。表将合约拆成 `exchange`、`contract`，按数据源、交易所、合约和 `date_time` 去重；`date_time` 是北京时间的名义结束时间，以无时区的 MySQL DATETIME 存储，读取时须按北京时间解释。价格、成交量和持仓量保留两位小数。重复同步更新相同 K 线，只保存名义结束时间已过去的 K 线。同步结果的数量为本次处理数，不代表新增数量，实际可获得数量取决于数据源，空结果也不代表历史数据完整。同步间隔过长时，超出最近 10000 根的缺口无法通过此接口回补。该功能不会自动处理断线补采或持续实时更新。

已有数据库需运行 `uv run python -m app.migrate_realtime_setting`，为 `future_instruments` 增加默认关闭的 `realtime_enabled` 字段；首次建表无需执行。数据管理页面可控制实时采集范围，只有开启且已有 5 分钟 K 线的合约才会被后台订阅。

已有数据库还需运行 `uv run python -m app.migrate_instrument_ticks`，为 `future_instruments` 增加 `price_tick`（最小价格变动）和 `tick_value`（一手最小波动金额）字段，并将两列调整为两位小数；首次建表无需执行。手动同步合约列表时，从天勤获取最小价格变动和合约乘数，使用两者乘积计算一手最小波动金额。无法取得有效参数时字段可能为空。

自选列表通过 `/api/v1/watchlists` 管理；支持创建、查询、重命名、删除列表，以及添加、移除、移动和排序合约。运行 `uv run python -m app.init_db` 可创建 `watchlists` 表，每行的 `symbols` JSON 数组按显示顺序保存合约。目标列表已有相同合约时，移动会返回 409 并保留原列表中的合约；排序请求与当前成员不一致时返回 409，避免覆盖并发修改。

数据管理页合并合约目录、自选列表和 `GET /api/v1/market-data/contracts` 返回的 5 分钟 K 线统计。实时采集通过 `PATCH /api/v1/market-data/contracts/{exchange}/{contract}/realtime` 设置。合约信息不存在时返回 404，已有合约信息但没有 K 线时请求开启采集返回 409。

K 线同步支持 `POST /api/v1/market-data/sync` 单合约同步和 `POST /api/v1/market-data/sync-batch` 批量同步。前端只提交当前筛选结果中勾选的合约，每批最多 200 个，逐个提交事务并返回各自的结果，每批成功写入后统一刷新实时订阅。也可通过 `POST /api/v1/market-data/contracts/{exchange}/{contract}/update` 更新单合约最新数据，或通过 `DELETE /api/v1/market-data/contracts/{exchange}/{contract}` 删除该合约全部 5 分钟 K 线。

图表支持 5 分钟、15 分钟、30 分钟、1 小时和 3 小时。5 分钟是 `future_klines_5m` 原始数据，其余周期只在查询时按每个交易日实际返回的 5 分钟 K 线行数聚合：15 分钟每 3 根、30 分钟每 6 根、1 小时每 12 根、3 小时每 36 根，聚合时间取组内最后一根的 `date_time`。停盘不会重置计数，也不会生成空 K 线，因此跨停盘后仍按实际第 N 根结束时间生成高周期 K 线。高周期当前只提供数据库快照，实时 WebSocket 仍只更新 5 分钟临时 K 线。

实时采集仅支持单个后端进程：启动后订阅数据库已有 5 分钟 K 线的合约，最新 Tick 保存在 Redis 的 `market:tqsdk:tick:last:{symbol}`，WebSocket 地址为 `/api/v1/futures/stream?symbol=DCE.jm2701`。新同步的合约会加入采集。数据库时间不要求与实时 K 线相邻，缺失的中间 K 线直接留空，收盘时可手动同步补齐。只要收到某个周期的 Tick 就开始聚合，进入下一周期后直接将上一根写入 MySQL；因此服务中途启动时，当前周期也会按已收到的 Tick 保存，数据不完整的部分由手动同步修正。Tick 序号缺失时会提示缺口，但不会阻止当前聚合入库。交易时段不能仅凭本地时间完全判断，生产使用前需结合实盘数据核对。数据库目前仅有 5 分钟数据，图表也仅提供 5 分钟周期。
