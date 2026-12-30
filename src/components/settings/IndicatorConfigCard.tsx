//! Full-width Sequoia Inset Grouped indicator preset & MA/EXPMA/MACD panel.
//!
//! Complies with AGENTS.md §11 (<=300 lines) and §15 (theme-adaptive).

import { For, Show } from 'solid-js'
import { resolveExpmaColors, resolveMaColors } from '../../utils/maPalette'
import { MaListEditor } from './MaListEditor'
import { useSettings } from './SettingsContext'

export function IndicatorConfigCard() {
  const { form, setForm, say, hasNewBadge } = useSettings()
  const mainOverlay = () => form.indicatorConfig?.mainOverlay ?? 'ma'
  const preset = () => form.indicatorConfig?.preset ?? 'classic'
  const ensureExpma = () =>
    form.indicatorConfig?.expma?.length ? [...form.indicatorConfig.expma] : [12, 50]
  const ensureMa = () =>
    form.indicatorConfig?.ma?.length ? [...form.indicatorConfig.ma] : [5, 10, 20]
  const maColors = () => resolveMaColors(ensureMa().length, form.indicatorConfig?.maColors)
  const expmaColors = () => resolveExpmaColors(ensureExpma().length, form.indicatorConfig?.expmaColors)

  const applyPreset = (p: 'ultra_short' | 'classic' | 'swing') => {
    const map = {
      ultra_short: { ma: [3, 5, 10], expma: [5, 20], macd: [6, 13, 5] as [number, number, number] },
      classic: { ma: [5, 10, 20], expma: [12, 50], macd: [12, 26, 9] as [number, number, number] },
      swing: { ma: [10, 30, 60], expma: [12, 60], macd: [19, 39, 9] as [number, number, number] },
    }
    const cfg = map[p]
    setForm('indicatorConfig', {
      preset: p,
      ma: cfg.ma,
      expma: cfg.expma,
      macd: cfg.macd,
      mainOverlay: mainOverlay(),
    })
  }

  return (
    <>
      <div class="seq-inset-label">
        <span>
          默认指标与均线
          <Show when={hasNewBadge('watchlist')}>
            <span class="new-pill">新</span>
          </Show>
        </span>
        <span class="seq-inset-hint">个股可在详情覆盖</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row">
        <div class="seq-row-text">
          <div class="seq-row-title">默认主图</div>
        </div>
        <div class="seq-seg" role="group" aria-label="默认主图均线">
          <button
            type="button"
            classList={{ active: mainOverlay() === 'ma' }}
            onClick={() => setForm('indicatorConfig', 'mainOverlay', 'ma')}
          >
            MA
          </button>
          <button
            type="button"
            classList={{ active: mainOverlay() === 'expma' }}
            onClick={() => setForm('indicatorConfig', 'mainOverlay', 'expma')}
          >
            EXPMA
          </button>
        </div>
      </div>

      <div class="seq-row stack-narrow">
        <div class="seq-row-text">
          <div class="seq-row-title">策略档位</div>
        </div>
        <div class="seq-seg" role="group" aria-label="指标策略档位">
          <button type="button" classList={{ active: preset() === 'ultra_short' }} onClick={() => applyPreset('ultra_short')}>
            超短
          </button>
          <button type="button" classList={{ active: preset() === 'classic' }} onClick={() => applyPreset('classic')}>
            经典
          </button>
          <button type="button" classList={{ active: preset() === 'swing' }} onClick={() => applyPreset('swing')}>
            波段
          </button>
          <button
            type="button"
            classList={{ active: preset() === 'custom' }}
            onClick={() => setForm('indicatorConfig', 'preset', 'custom')}
          >
            自定义
          </button>
        </div>
      </div>

      <Show
        when={preset() === 'custom'}
        fallback={
          <>
            <div class="seq-row stack-narrow">
              <div class="seq-row-text">
                <div class="seq-row-title">MA 均线</div>
              </div>
              <div class="seq-ind-chips">
                <For each={ensureMa()}>
                  {(p, i) => (
                    <span class="seq-ind-chip">
                      <span class="seq-ind-dot" style={{ background: maColors()[i()] }} />
                      {p}
                    </span>
                  )}
                </For>
              </div>
            </div>
            <div class="seq-row stack-narrow">
              <div class="seq-row-text">
                <div class="seq-row-title">EXPMA 均线</div>
              </div>
              <div class="seq-ind-chips">
                <For each={ensureExpma()}>
                  {(p, i) => (
                    <span class="seq-ind-chip">
                      <span class="seq-ind-dot" style={{ background: expmaColors()[i()] }} />
                      {p}
                    </span>
                  )}
                </For>
              </div>
            </div>
            <div class="seq-row">
              <div class="seq-row-text">
                <div class="seq-row-title">MACD 参数</div>
              </div>
              <span class="mono" style={{ 'font-size': '12px', color: 'var(--muted)' }}>
                {(form.indicatorConfig?.macd ?? [12, 26, 9]).join(' / ')}
              </span>
            </div>
          </>
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <div class="quick-fill-row" style={{ 'margin-bottom': '8px' }}>
            <button
              type="button"
              class="quick-fill-chip"
              onClick={() => {
                setForm('indicatorConfig', 'ma', [5, 10, 20, 60, 120])
                setForm('indicatorConfig', 'maColors', resolveMaColors(5, form.indicatorConfig?.maColors))
                say('已填入经典五线 MA', 'ok')
              }}
            >
              五线 MA
            </button>
            <button
              type="button"
              class="quick-fill-chip"
              onClick={() => {
                setForm('indicatorConfig', 'expma', [5, 10, 20, 60])
                setForm('indicatorConfig', 'expmaColors', resolveExpmaColors(4, form.indicatorConfig?.expmaColors))
                say('已填入四线 EXPMA', 'ok')
              }}
            >
              四线 EXP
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
          <div class="custom-group" style={{ 'margin-top': '8px' }}>
            <span class="custom-title">MACD (快/慢/信号):</span>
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
    </>
  )
}
