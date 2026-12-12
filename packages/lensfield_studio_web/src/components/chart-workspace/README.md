# K 线图工作区

`ChartWorkspace` 是受控的图表工作区。调用方传入当前合约、周期、行情、自选和扫描能力；组件负责展示、指标、回放和交互，不直接请求后端或创建 WebSocket。项目内的接入示例是 `src/pages/Charts.tsx`，后端适配代码位于 `src/features/chart-data/`。

## 目录

```text
chart-workspace/
  index.tsx          工作区入口及公开属性
  types.ts           外部数据、回调及业务类型
  ChartPane.tsx      图表区域、行情状态和回放编排
  Toolbar.tsx        周期、指标和功能入口
  market.ts          历史和实时 K 线合并
  chart/             Lightweight Charts 图表、指标和绘制
  replay/            回放状态与控制栏
  contracts/         合约搜索
  watchlist/         自选面板和操作
  scanner/           技术信号扫描弹窗
```

## 外部接口

入口导出 `ChartWorkspaceProps` 和数据类型，主要属性如下：

| 属性 | 作用 |
| --- | --- |
| `symbol`、`period` | 当前合约标识和周期，周期单位为秒 |
| `onSymbolChange`、`onPeriodChange` | 用户切换合约或周期时通知调用方更新受控值 |
| `contracts` | 合约数组及加载、错误、重试状态 |
| `market.history` | 当前合约、当前周期的历史 K 线 |
| `market.live` | 实时 K 线，以及可选的实时周期起始时间 |
| `market.status`、`price`、`pending`、`fetching`、`error`、`retry` | 行情显示状态与重试操作 |
| `watchlists` | 自选列表、错误信息、变更操作和报价订阅 |
| `scanSignals` | 根据自选列表 ID 返回扫描结果的异步函数 |

`contracts.items` 的每一项为 `{ symbol, name }`，其中 `symbol` 是调用方定义的稳定标识，必须与 `symbol` 属性及自选列表中的标识一致。当前后端适配器使用 `[交易所, 合约代码]` 的 JSON 字符串作为标识；其他调用方也可以使用普通字符串。

`market.history` 和 `market.live.candle` 使用 `KlineChartData`，即 Lightweight Charts 的 `CandlestickData<Time>` 加可选的数字字段 `volume`。传入有效的非负成交量后，开启成交量指标即可显示对应柱；成交量缺失时仍显示 K 线，不会把缺失值当作零。组件会按时间排序并合并数据：实时 K 线的时间与历史最后一根相同时会替换该根；若指定 `bucketStart`，会移除该周期内已被实时 K 线覆盖的历史记录。`bucketStart` 为 Unix 秒，不能确定时传 `null`。

`watchlists.change` 接收带 `type` 的 `WatchlistCommand`，包括创建、重命名、删除、添加、移除、跨列表移动和排序。`subscribeQuotes(symbols, onQuote)` 由调用方负责订阅并返回清理函数；组件在切换列表或卸载时调用该清理函数。

工作区的行情和合约数据应随受控 `symbol`、`period` 的变化同步切换。不要把旧合约的行情作为新合约的数据传入；切换过程中可以传空历史数据和加载状态。

## 回放与指标

选择回放起点时，组件会冻结当时已加载的 K 线，并只将播放到当前位置的数据传给图表。指标订阅图表数据变化，因此播放和单步前进时会重新计算；实时行情不会改变已经开始的回放。切换合约或周期会退出当前回放。

指标的计算和绘制位于 `chart/indicators/`，与 API、WebSocket 和工作区布局分离。涉及多个文件的线段指标放在 `segment/` 中；EMA、MACD、成交量和反包形态各自保留为单个文件。新增指标时沿用这一组织方式，并在该目录的 `index.ts` 中注册。成交量使用主图的独立叠加刻度，不调整 K 线的价格刻度；数据更新及回放时会跟随当前可见 K 线同步。

成交量使用包含当前 K 线在内的 80 根成交量均值判断：超过均值 3 倍显示橙色；否则超过均值 1.2 倍，且上一根成交量不等于当前这条 1.2 倍阈值时显示黄色，其余柱使用涨跌颜色。连续有效成交量不足 80 根时保留涨跌颜色。
