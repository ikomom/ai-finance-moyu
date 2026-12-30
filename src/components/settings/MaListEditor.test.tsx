// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render } from 'solid-js/web'
import { MaListEditor } from './MaListEditor'
import { DEFAULT_EXPMA_COLORS, DEFAULT_MA_COLORS, MAX_MA_COUNT } from '../../utils/maPalette'

describe('MaListEditor', () => {
  it('renders current MAs, adds a new line with suggested period, changes color, and removes lines down to 1', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onChange = vi.fn()

    render(
      () => <MaListEditor periods={[5, 10, 20]} colors={['#f59e0b', '#c084fc', '#38bdf8']} onChange={onChange} />,
      container
    )

    expect(container.querySelectorAll('.ma-chip-item').length).toBe(3)

    // Click "+ 添加均线" -> appends 30 (next suggested common period) + 4th palette color
    const addBtn = container.querySelector('.ma-action-btn.primary') as HTMLButtonElement
    addBtn.click()
    expect(onChange).toHaveBeenLastCalledWith(
      [5, 10, 20, 30],
      ['#f59e0b', '#c084fc', '#38bdf8', DEFAULT_MA_COLORS[3]]
    )

    // Change color of first MA
    const colorInput = container.querySelector('.ma-color-input') as HTMLInputElement
    colorInput.value = '#ff0088'
    colorInput.dispatchEvent(new Event('input', { bubbles: true }))
    expect(onChange).toHaveBeenLastCalledWith([5, 10, 20], ['#ff0088', '#c084fc', '#38bdf8'])

    // Remove second MA (MA10)
    const removeBtns = container.querySelectorAll('.ma-chip-remove')
    expect(removeBtns.length).toBe(3)
    ;(removeBtns[1] as HTMLButtonElement).click()
    expect(onChange).toHaveBeenLastCalledWith([5, 20], ['#f59e0b', '#38bdf8'])

    container.remove()
  })

  it('hides delete button when only 1 MA remains and disables add button at MAX_MA_COUNT', () => {
    const oneBox = document.createElement('div')
    document.body.appendChild(oneBox)
    render(() => <MaListEditor periods={[20]} onChange={() => {}} />, oneBox)
    expect(oneBox.querySelectorAll('.ma-chip-remove').length).toBe(0)
    oneBox.remove()

    const maxBox = document.createElement('div')
    document.body.appendChild(maxBox)
    render(
      () => <MaListEditor periods={[3, 5, 10, 20, 30, 60, 120, 250]} onChange={() => {}} />,
      maxBox
    )
    const addBtn = maxBox.querySelector('.ma-action-btn.primary') as HTMLButtonElement
    expect(addBtn.disabled).toBe(true)
    expect(maxBox.querySelectorAll('.ma-chip-item').length).toBe(MAX_MA_COUNT)
    maxBox.remove()
  })

  it('supports kind="expma" with EXP prefixes, default EXPMA palette, and add/color/remove', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const onChange = vi.fn()

    render(
      () => (
        <MaListEditor
          kind="expma"
          periods={[12, 50]}
          colors={['#f59e0b', '#a855f7']}
          onChange={onChange}
        />
      ),
      container
    )

    expect(container.textContent).toContain('EXPMA 指数均线')
    const prefixes = Array.from(container.querySelectorAll('.ma-chip-prefix')).map((el) => el.textContent)
    expect(prefixes).toEqual(['EXP', 'EXP'])

    // Click "+ 添加EXPMA" -> appends 5 (first unused in COMMON_EXPMA_PERIODS) + 3rd EXPMA palette color
    const addBtn = container.querySelector('.ma-action-btn.primary') as HTMLButtonElement
    addBtn.click()
    expect(onChange).toHaveBeenLastCalledWith(
      [12, 50, 5],
      ['#f59e0b', '#a855f7', DEFAULT_EXPMA_COLORS[2]]
    )

    // Change color of second EXPMA
    const colorInputs = container.querySelectorAll('.ma-color-input')
    ;(colorInputs[1] as HTMLInputElement).value = '#00e5ff'
    colorInputs[1].dispatchEvent(new Event('input', { bubbles: true }))
    expect(onChange).toHaveBeenLastCalledWith([12, 50], ['#f59e0b', '#00e5ff'])

    container.remove()
  })
})
