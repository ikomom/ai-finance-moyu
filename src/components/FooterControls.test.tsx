// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render } from 'solid-js/web'
import { FooterControls, KLINE_PERIODS } from './FooterControls'

describe('FooterControls', () => {
  it('renders default subchart buttons and view mode buttons', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    const onToggleView = vi.fn()
    const onSelectPeriod = vi.fn()

    render(
      () => (
        <FooterControls
          viewMode="trend"
          onToggleView={onToggleView}
          klinePeriod="day"
          onSelectPeriod={onSelectPeriod}
        />
      ),
      container
    )

    const buttons = container.querySelectorAll('button')
    const texts = Array.from(buttons).map((b) => b.textContent?.trim())
    expect(texts).toContain('分时')
    expect(texts).toContain('日K')
    expect(texts).toContain('▾')
  })

  it('renders active period label (e.g. 60分 and 120分)', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    render(
      () => (
        <FooterControls
          viewMode="kline"
          onToggleView={() => {}}
          klinePeriod="60m"
          onSelectPeriod={() => {}}
        />
      ),
      container
    )

    const mainBtn = container.querySelector('.mode-pill.kline-main-pill')
    expect(mainBtn?.textContent?.trim()).toBe('60分')
    expect(mainBtn?.classList.contains('active')).toBe(true)
  })

  it('toggles period popover on arrow click and triggers onSelectPeriod', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    const onToggleView = vi.fn()
    const onSelectPeriod = vi.fn()

    render(
      () => (
        <FooterControls
          viewMode="trend"
          onToggleView={onToggleView}
          klinePeriod="day"
          onSelectPeriod={onSelectPeriod}
        />
      ),
      container
    )

    const arrowBtn = container.querySelector('.mode-pill.kline-arrow-pill') as HTMLButtonElement
    expect(arrowBtn).not.toBeNull()

    // Popover initially closed
    expect(container.querySelector('.kline-period-popover')).toBeNull()

    // Click arrow to open
    arrowBtn.click()
    const popover = container.querySelector('.kline-period-popover')
    expect(popover).not.toBeNull()

    // Verify all 6 period items exist
    const periodButtons = popover!.querySelectorAll('.period-item')
    expect(periodButtons.length).toBe(KLINE_PERIODS.length)
    expect(periodButtons.length).toBe(6)

    // Click 120分
    const btn120 = Array.from(periodButtons).find((b) => b.textContent?.trim() === '120分') as HTMLButtonElement
    expect(btn120).not.toBeNull()
    btn120.click()

    expect(onSelectPeriod).toHaveBeenCalledWith('120m')
    expect(onToggleView).toHaveBeenCalledWith('kline')
    // Popover closes after selection
    expect(container.querySelector('.kline-period-popover')).toBeNull()
  })

  it('toggles five_day mode and trend mode correctly', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onToggleView = vi.fn()

    render(
      () => (
        <FooterControls
          viewMode="five_day"
          onToggleView={onToggleView}
          klinePeriod="day"
        />
      ),
      container
    )

    const trendBtn = container.querySelector('.mode-pill.trend-main-pill') as HTMLButtonElement
    expect(trendBtn?.textContent?.trim()).toBe('5日')
    expect(trendBtn?.classList.contains('active')).toBe(true)

    trendBtn.click()
    expect(onToggleView).toHaveBeenCalledWith('trend')
  })

  it('restores saved five_day submode when returning from kline view', () => {
    localStorage.setItem('trend_view_submode', 'five_day')
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onToggleView = vi.fn()

    render(
      () => (
        <FooterControls
          viewMode="kline"
          onToggleView={onToggleView}
          klinePeriod="day"
        />
      ),
      container
    )

    const trendBtn = container.querySelector('.mode-pill.trend-main-pill') as HTMLButtonElement
    expect(trendBtn?.textContent?.trim()).toBe('5日')

    trendBtn.click()
    expect(onToggleView).toHaveBeenCalledWith('five_day')
  })

  it('displays dynamic 2-to-5 day label and supports selecting day count from popover', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onSelectTrendDays = vi.fn()

    render(
      () => (
        <FooterControls
          viewMode="five_day"
          trendDays={3}
          onToggleView={() => {}}
          onSelectTrendDays={onSelectTrendDays}
          klinePeriod="day"
        />
      ),
      container
    )

    const trendBtn = container.querySelector('.mode-pill.trend-main-pill') as HTMLButtonElement
    expect(trendBtn?.textContent?.trim()).toBe('3日')

    const arrowBtn = container.querySelector('.mode-pill.trend-arrow-pill') as HTMLButtonElement
    arrowBtn.click()
    const items = Array.from(container.querySelectorAll('.trend-period-popover .period-item'))
    expect(items.map((el) => el.textContent?.trim())).toEqual(['当日', '2日', '3日', '4日', '5日'])

    ;(items[3] as HTMLButtonElement).click()
    expect(onSelectTrendDays).toHaveBeenCalledWith(4)
    container.remove()
  })

  it('highlights both VOL and MACD pills simultaneously in multi-select both mode and clears both in none mode', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onToggleSubchart = vi.fn()

    render(
      () => (
        <FooterControls
          subchartMode="both"
          onToggleSubchart={onToggleSubchart}
          viewMode="trend"
          onToggleView={() => {}}
        />
      ),
      container
    )

    const pills = container.querySelectorAll('.subchart-multi-group .mode-pill')
    expect(pills.length).toBe(2)
    expect(pills[0].classList.contains('active')).toBe(true)
    expect(pills[1].classList.contains('active')).toBe(true)
    expect(pills[0].getAttribute('aria-pressed')).toBe('true')
    expect(pills[1].getAttribute('aria-pressed')).toBe('true')

    ;(pills[0] as HTMLButtonElement).click()
    ;(pills[1] as HTMLButtonElement).click()
    expect(onToggleSubchart).toHaveBeenNthCalledWith(1, 'vol')
    expect(onToggleSubchart).toHaveBeenNthCalledWith(2, 'macd')
    container.remove()

    const noneBox = document.createElement('div')
    document.body.appendChild(noneBox)
    render(
      () => (
        <FooterControls
          subchartMode="none"
          onToggleSubchart={onToggleSubchart}
          viewMode="trend"
          onToggleView={() => {}}
        />
      ),
      noneBox
    )
    const nonePills = noneBox.querySelectorAll('.subchart-multi-group .mode-pill')
    expect(nonePills[0].classList.contains('active')).toBe(false)
    expect(nonePills[1].classList.contains('active')).toBe(false)
    noneBox.remove()
  })
})
