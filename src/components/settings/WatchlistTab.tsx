import { WatchEditor } from '../WatchEditor'
import { DataSourceCard } from './DataSourceCard'
import { IndicatorConfigCard } from './IndicatorConfigCard'
import { useSettings } from './SettingsContext'
import './WatchlistTab.css'

export function WatchlistTab() {
  const {
    form,
    updateItem,
    addItem,
    addItemWith,
    removeItem,
    moveItem,
    sortItems,
    addLine,
    updateLine,
    removeLine,
    createGroup,
    renameGroup,
    deleteGroup,
    say,
  } = useSettings()

  return (
    <div class="tab-pane">
      {/* 1. 数据源通道与 API 配置 */}
      <DataSourceCard />

      {/* 2. 行情指标策略默认档位 */}
      <IndicatorConfigCard />

      {/* 3. 自选股票池与仓位 */}
      <div class="card">
        <div class="card-title-row">
          <h2>自选股票池与仓位</h2>
          <span class="card-badge">共 {form.watchlist.length} 只标的</span>
        </div>
        <p class="hint">
          在上方搜索框直接输入股票中文、拼音或代码加入自选；在下方输入框直接输入中文也会自动智能解析为标准代码。
        </p>
        <WatchEditor
          items={form.watchlist}
          groups={form.groups}
          update={updateItem}
          add={addItem}
          addWithItem={addItemWith}
          remove={removeItem}
          move={moveItem}
          sort={sortItems}
          addLine={addLine}
          updateLine={updateLine}
          removeLine={removeLine}
          onCreateGroup={createGroup}
          onRenameGroup={renameGroup}
          onDeleteGroup={deleteGroup}
          onToast={(text, kind) => say(text, kind)}
        />
      </div>
    </div>
  )
}
