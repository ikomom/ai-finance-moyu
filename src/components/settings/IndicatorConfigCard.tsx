import { Show } from 'solid-js'
import { resolveExpmaColors, resolveMaColors } from '../../utils/maPalette'
import { MaListEditor } from './MaListEditor'
import { useSettings } from './SettingsContext'

export function IndicatorConfigCard() {
  const { form, setForm, say } = useSettings()
  const mainOverlay = () => form.indicatorConfig?.mainOverlay ?? 'ma'
  const ensureExpma = () => (form.indicatorConfig?.expma?.length ? [...form.indicatorConfig.expma] : [12, 50])
  const ensureMa = () => (form.indicatorConfig?.ma?.length ? [...form.indicatorConfig.ma] : [5, 10, 20])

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
          <p class="opt-desc">显示自定义数量（1~8 条）简单移动平均线与自定义配色（点击 K 线左上角图例可随时秒切）</p>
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
          <p class="opt-desc">显示自定义数量（1~8 条）指数平滑均线与自定义配色，反应更快、假交叉更少</p>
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
          <p class="opt-desc">自由增删 MA / EXPMA 均线数量（1~8 条）、自定义每条周期与颜色，以及 MACD 参数</p>

          <Show when={form.indicatorConfig?.preset === 'custom'}>
            <div class="custom-indicator-inputs" style="margin-top: 8px;" onClick={(e) => e.stopPropagation()}>
              <div class="quick-fill-row" style="margin-bottom: 8px;">
                <span class="quick-fill-label">快捷填入档位：</span>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'ma', [3, 5, 10])
                    setForm('indicatorConfig', 'maColors', resolveMaColors(3, form.indicatorConfig?.maColors))
                    setForm('indicatorConfig', 'expma', [5, 20])
                    setForm('indicatorConfig', 'expmaColors', resolveExpmaColors(2, form.indicatorConfig?.expmaColors))
                    setForm('indicatorConfig', 'macd', [6, 13, 5])
                    say('已快捷填入「极速超短」参数', 'ok')
                  }}
                >
                  ⚡ 极速超短 (3/5/10)
                </button>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'ma', [5, 10, 20])
                    setForm('indicatorConfig', 'maColors', resolveMaColors(3, form.indicatorConfig?.maColors))
                    setForm('indicatorConfig', 'expma', [12, 50])
                    setForm('indicatorConfig', 'expmaColors', resolveExpmaColors(2, form.indicatorConfig?.expmaColors))
                    setForm('indicatorConfig', 'macd', [12, 26, 9])
                    say('已快捷填入「经典短线」参数', 'ok')
                  }}
                >
                  🎯 经典短线 (5/10/20)
                </button>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'ma', [10, 30, 60])
                    setForm('indicatorConfig', 'maColors', resolveMaColors(3, form.indicatorConfig?.maColors))
                    setForm('indicatorConfig', 'expma', [12, 60])
                    setForm('indicatorConfig', 'expmaColors', resolveExpmaColors(2, form.indicatorConfig?.expmaColors))
                    setForm('indicatorConfig', 'macd', [19, 39, 9])
                    say('已快捷填入「中线波段」参数', 'ok')
                  }}
                >
                  🌊 中线波段 (10/30/60)
                </button>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'ma', [5, 10, 20, 60, 120])
                    setForm('indicatorConfig', 'maColors', resolveMaColors(5, form.indicatorConfig?.maColors))
                    say('已快捷填入「经典五线 (5/10/20/60/120)」MA 均线', 'ok')
                  }}
                >
                  📈 经典五线MA (5/10/20/60/120)
                </button>
                <button
                  type="button"
                  class="quick-fill-chip"
                  onClick={() => {
                    setForm('indicatorConfig', 'expma', [5, 10, 20, 60])
                    setForm('indicatorConfig', 'expmaColors', resolveExpmaColors(4, form.indicatorConfig?.expmaColors))
                    say('已快捷填入「四线 EXPMA (5/10/20/60)」', 'ok')
                  }}
                >
                  ✨ 四线EXP (5/10/20/60)
                </button>
              </div>
              <MaListEditor
                kind="ma"
                periods={ensureMa()}
                colors={form.indicatorConfig?.maColors}
                onChange={(nextPeriods, nextColors) => {
                  setForm('indicatorConfig', 'ma', nextPeriods)
                  setForm('indicatorConfig', 'maColors', nextColors)
                }}
              />
              <MaListEditor
                kind="expma"
                periods={ensureExpma()}
                colors={form.indicatorConfig?.expmaColors}
                onChange={(nextPeriods, nextColors) => {
                  setForm('indicatorConfig', 'expma', nextPeriods)
                  setForm('indicatorConfig', 'expmaColors', nextColors)
                }}
              />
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
