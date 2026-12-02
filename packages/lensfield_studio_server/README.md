# Lensfield Studio Server

运行 `uv sync`，复制 `.env.example` 为 `.env` 后执行 `uv run python main.py`。默认监听 `127.0.0.1:8000`，健康检查为 `GET /health`，文档位于 `/docs`。

环境变量优先于项目目录下的 `.env`。`HOST`、`PORT` 和 `RELOAD` 由 `python main.py` 启动入口使用；直接运行 Uvicorn 时需使用其命令行参数设置监听地址。`/health` 仅检查应用能否响应，不检查外部服务。

日志输出到标准错误，级别由 `LOG_LEVEL` 控制。错误响应包含 `code` 和 `message`，校验错误额外包含 `details`；业务代码可抛出 `app.middlewares.exceptions.AppError`。

`app/middlewares/infrastructure.py` 分别预留 Redis、MySQL 和 RabbitMQ 生命周期入口，当前不建立连接。后续可在对应入口创建客户端，在 `yield` 后关闭，并将共享客户端放入 `app.state`。

数据服务通过 `request.app.state.data_provider` 获取，调用 `get_kline_data(symbol, interval_seconds, data_length=200)` 返回 `list[KlineData]`。在 `.env` 中设置 `TQSDK_USERNAME` 和 `TQSDK_PASSWORD`；首次调用时才连接 TqSdk，应用关闭时释放连接。可通过 `source` 参数选择已注册的数据源，目前只注册了 `tqsdk`。

该方法是阻塞调用，在异步路由中请使用 `await run_in_threadpool(provider.get_kline_data, symbol, interval_seconds, data_length)`。返回值是快照，当前没有持续驱动行情更新的订阅循环，不保证重复调用取得实时行情。独立脚本可自行创建 `DataProvider()` 并在使用结束后调用 `close()`。

`KlineData.date_time` 为带 `+08:00` 时区的周期结束时间，计算方式是 TqSdk 的 K 线起点加周期秒数；例如 14:55 的 5 分钟线标为 15:00。这个时间是按自然时间计算的周期结束点，不含交易所日历处理；遇到交易间歇、夜盘收盘、日线或其他不满一个自然周期的 K 线时，不保证等于实际交易收盘时间。

期货 K 线接口为 `GET /api/v1/futures/kline?symbol=SHFE.cu2501&interval_seconds=300&data_length=200`，返回 `KlineData` 数组。
