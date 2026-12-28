import { Show } from 'solid-js'
import { useSettings } from './SettingsContext'

export function IndicatorConfigCard() {
  const { form, setForm, say } = useSettings()
  const mainOverlay = () => form.indicatorConfig?.mainOverlay ?? 'ma'
  const ensureExpma = () => form.indicatorConfig?.expma ?? [12, 50]

  return (
    <div class="card">
      <div class="card-title-row">
        <h2>行情指标策略默认档位</h2>
        <span class="card-badge">MA / EXPMA / MACD</span>
      </div>
      <p class="hint">
        设置分时图与 K 线所用的指标响应速度。极速超短适合打板与日内监控，中线波段平滑抗钝化。自选个股可展开「详情」单独覆盖。
      </p>

      {/* 默认主图均线切换 */}
      <div class="grid-options col-2" style="margin-bottom: 12px;">
        <div
          class="opt-card"
          style="padding: 8px 12px;"
          classList={{ active: mainOverlay() === 'ma' }}
          onClick={() => setForm('indicatorConfig', 'mainOverlay', 'ma')}
        >
          <div class="opt-head">
            <span class="opt-icon">📊</span>
            <span class="opt-name">默认主图：普通 MA</span>
            <span class="opt-badge">简单均线</span>
          </div>
          <p class="opt-desc">显示 MA 3条简单移动平均线（点击 K 线左上角图例可随时秒切）</p>
        </div>
        <div
          class="opt-card"
          style="padding: 8px 12px;"
          classList={{ active: mainOverlay() === 'expma' }}
          onClick={() => setForm('indicatorConfig', 'mainOverlay', 'expma')}
        >
          <div class="opt-head">
            <span class="opt-icon">📈</span>
            <span class="opt-name">默认主图：EXPMA</span>
            <span class="opt-badge">指数均线</span>
          </div>
          <p class="opt-desc">显示 EXPMA 2条指数平滑均线，反应更快、假交叉更少</p>
        </div>
      </div>

      {/* 策略档位 */}
      <div class="grid-options col-3">
        <div
          class="opt-card"
          classList={{ active: form.indicatorConfig?.preset === 'ultra_short' }}
          onClick={() =>
            setForm('indicatorConfig', {
              preset: 'ultra_short',
              ma: [3, 5, 10],
              expma: [5, 20],
              macd: [6, 13, 5],
              mainOverlay: mainOverlay(),
            })
          }
        >
          <div class="opt-head">
            <span class="opt-icon">⚡</span>
            <span class="opt-name">极速超短</span>
            <span class="opt-badge">打板龙头</span>
          </div>
          <p class="opt-desc">MA 3/5/10 · EXP 5/20 · MACD 6/13/5。极度敏锐，适合日内与超短拐点确认</p>
        </div>

        <div
          class="opt-card"
          classList={{ active: (form.indicatorConfig?.preset ?? 'classic') === 'classic' }}
          onClick={() =>
            setForm('indicatorConfig', {
              preset: 'classic',
              ma: [5, 10, 20],
              expma: [12, 50],
              macd: [12, 26, 9],
              mainOverlay: mainOverlay(),
            })
          }
        >
          <div class="opt-head">
            <span class="opt-icon">🎯</span>
            <span class="opt-name">经典短线</span>
            <span class="opt-badge">标准默认</span>
          </div>
          <p class="opt-desc">MA 5/10/20 · EXP 12/50 · MACD 12/26/9。兼顾平滑度与过滤假突破，最普遍使用</p>
        </div>

        <div
          class="opt-card"
          classList={{ active: form.indicatorConfig?.preset === 'swing' }}
          onClick={() =>
            setForm('indicatorConfig', {
              preset: 'swing',
              ma: [10, 30, 60],
              expma: [12, 60],
              macd: [19, 39, 9],
              mainOverlay: mainOverlay(),
            })
          }
        >
          <div class="opt-head">
            <span class="opt-icon">🌊</span>
            <span class="opt-name">中线波段</span>
            <span class="opt-badge">趋势追踪</span>
          </div>
          <p class="opt-desc">MA 10/30/60 · EXP 12/60 · MACD 19/39/9。大周期均线多头，彻底规避杂音与钝化</p>
        </div>
      </div>

      {/* 自定义参数 */}
      <div style="margin-top: 10px;">
        <div
          class="opt-card"
          style="padding: 10px 14px;"
          classList={{ active: form.indicatorConfig?.preset === 'custom' }}
          onClick={() => {
            if (form.indicatorConfig?.preset !== 'custom') {
              setForm('indicatorConfig', 'preset', 'custom')
            }
          }}
        >
          <div class="opt-head" style="margin-bottom: 4px;">
            <span class="opt-icon">🛠️</span>
            <span class="opt-name">自定义参数</span>
            <span class="opt-badge">高级定制</span>
          </div>
          <p class="opt-desc">自由定义 K 线均线周期（MA / EXPMA）与 MACD 响应参数</p>

          <Show when={form.indicatorConfig?.preset === 'custom'}>
            <div class="custom-indicator-inputs" style="margin-top: 8px;" onClick={(e) => e.stopPropagation()}>
              <div class="quick-fill-row" style="margin-bottom: 8px;">
                <span class="quick-fill-label">快捷填入档位：</span>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'ma', [3, 5, 10])
                    setForm('indicatorConfig', 'expma', [5, 20])
                    setForm('indicatorConfig', 'macd', [6, 13, 5])
                    say('已快捷填入「极速超短」参数', 'ok')
                  }}
                >
                  ⚡ 极速超短 (3/5/10 · EXP 5/20 · 6/13/5)
                </button>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'ma', [5, 10, 20])
                    setForm('indicatorConfig', 'expma', [12, 50])
                    setForm('indicatorConfig', 'macd', [12, 26, 9])
                    say('已快捷填入「经典短线」参数', 'ok')
                  }}
                >
                  🎯 经典短线 (5/10/20 · EXP 12/50 · 12/26/9)
                </button>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'ma', [10, 30, 60])
                    setForm('indicatorConfig', 'expma', [12, 60])
                    setForm('indicatorConfig', 'macd', [19, 39, 9])
                    say('已快捷填入「中线波段」参数', 'ok')
                  }}
                >
                  🌊 中线波段 (10/30/60 · EXP 12/60 · 19/39/9)
                </button>
              </div>
              <div class="custom-group">
                <span class="custom-title">MA 均线周期:</span>
                {[0, 1, 2].map((i) => (
                  <input
                    type="number"
                    min="1"
                    max="250"
                    value={form.indicatorConfig?.ma?.[i] ?? [5, 10, 20][i]}
                    onInput={(e) => {
                      const v = Math.max(1, Math.min(250, Number(e.currentTarget.value) || [5, 10, 20][i]))
                      setForm('indicatorConfig', 'ma', i, v)
                    }}
                  />
                ))}
              </div>
              <div class="custom-group">
                <span class="custom-title">EXPMA (快/慢):</span>
                {[0, 1].map((i) => (
                  <input
                    type="number"
                    min="1"
                    max="250"
                    value={ensureExpma()[i]}
                    onInput={(e) => {
                      const def = [12, 50][i]
                      const v = Math.max(1, Math.min(250, Number(e.currentTarget.value) || def))
                      const next: [number, number] = [...ensureExpma()] as [number, number]
                      next[i] = v
                      setForm('indicatorConfig', 'expma', next)
                    }}
                  />
                ))}
              </div>
              <div class="custom-group">
                <span class="custom-title">MACD 参数 (快/慢/信号):</span>
                {[0, 1, 2].map((i) => (
                  <input
                    type="number"
                    min="1"
                    max="250"
                    value={form.indicatorConfig?.macd?.[i] ?? [12, 26, 9][i]}
                    onInput={(e) => {
                      const v = Math.max(1, Math.min(250, Number(e.currentTarget.value) || [12, 26, 9][i]))
                      setForm('indicatorConfig', 'macd', i, v)
                    }}
                  />
                ))}
              </div>
            </div>
          </Show>
        </div>
      </div>
    </div>
  )
}
