# 指数关键整数关口 (Index Milestone) 规范文档

> 业务域：`宏观与指数 (macro)`  
> 核心标签：`趋势动量 | 施密特滞回 | 量价分级 | 纯后台计算`

---

## 1. 业务定位与看盘指引

- **看盘意图**：跟踪大盘指数（上证指数、创业板指、沪深 300、深证成指等）在整数心理关口（如 2300、3300、3400、10500 点）的突破与跌破行为。
- **分级语义**：结合**当日红绿盘 (`change_pct`)**、**分时走势方向/均线斜率**与**短线成交量能 (`vol_ratio >= 1.5x`)**，避免在下跌反抽途中误报“强势突破”：
  - `🚀 强势突破`：红盘 + 放量 (`>= 1.5x`) + 非承压走势向上突破；
  - `📈 突破`：红盘 + 平量/缩量向上突破；
  - `📈 放量收复`：绿盘 + 放量 (`>= 1.5x`) 向上收复关口（绿盘缩量反抽静默过滤）；
  - `💥 放量跌破` / `📉 跌破`：绿盘向下跌破关口；
  - `⚠️ 回落失守`：红盘冲高回落穿过关口。

---

## 2. 数学公式与算法细节

1. **关口步长 ($S$)**：
   - 万点级指数（`sz399001`、`sz399106` 或现价 $\ge 5000$）：$S = 500$；
   - 千点级指数（`sh000001`、`sz399006`、`sh000300` 等）：$S = 100$。
2. **施密特滞回状态机（$\delta = 0.1\%$）**：
   - 向上触发阈值：$K_{\text{up}} = K \times (1 + 0.001)$，且仅当该关口处于 `Below` 状态时触发并切换为 `Above`；
   - 向下触发阈值：$K_{\text{down}} = K \times (1 - 0.001)$，且仅当该关口处于 `Above` 状态时触发并切换为 `Below`；
   - 未跨越反向滞回阈值前，同一关口不会因贴线微幅锯齿反复触发。
3. **量能与趋势确认**：
   - 优先复用 `trend_engine::TrendSignal` 的近 4m/20m 动态量比 (`vol_ratio >= 1.5`)、MA20 15m 斜率 (`slope_pct`) 与定性形态 (`TrendState`)；
   - 分时未就绪时回退至 `CrossingTracker` 的 15~120 秒 Tick 窗口，且日内已交易分钟数分母保底 `10.0` 分钟，平滑 `09:30–09:40` 开盘集合竞价量能尖峰。

---

## 3. 数据契约与时段规则

- **生效时段**：仅在连续交易时段（`09:30–11:30`、`13:00–14:56`）触发，盘前、集合竞价及休市期间静默。
- **事件结构**：`CrossingEvent::IndexMilestone` 携带 `code`、`milestone`、`isBreakout`、`price`、`changePct` 及 `tone: MilestoneTone`（向后兼容 `#[serde(default)]`）。

---

## 4. 告警阈值与防扰规范

- 滞回缓冲：`±0.1%`（`MILESTONE_HYSTERESIS_PCT = 0.001`）；
- 放量倍数：`1.5x`（`MILESTONE_VOLUME_MULT = 1.5`）；
- 绿盘缩量反抽：静默不报；
- 冷却机制：同一指数同方向同关口受 `CrossingTracker` 冷却窗口与每标的 60 秒桌面通知频控保护。

---

## 5. 验收基准与测试对齐

- **后端实现**：
  - [milestone.rs](file:///d:/Project/private/ai/ai-finance-moyu/src-tauri/src/crossing/milestone.rs)
  - [tracker.rs](file:///d:/Project/private/ai/ai-finance-moyu/src-tauri/src/crossing/tracker.rs)
  - [format.rs](file:///d:/Project/private/ai/ai-finance-moyu/src-tauri/src/crossing/format.rs)
  - [types.rs](file:///d:/Project/private/ai/ai-finance-moyu/src-tauri/src/crossing/types.rs)
- **单元测试**：`crossing::milestone::tests` 与 `crossing::tests::anomaly::index_symbols_produce_milestone_and_no_stock_anomalies` 覆盖滞回防锯齿、绿盘弱反抽过滤、放量收复、红盘回落失守及 Tick 窗口兜底。
