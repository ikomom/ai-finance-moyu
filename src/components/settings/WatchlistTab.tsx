import { createSignal, Show } from 'solid-js'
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
    hasNewBadge,
  } = useSettings()

  const [subTab, setSubTab] = createSignal<'pool' | 'config'>('pool')

  return (
    <div class="tab-pane">
      <div class="seq-pane-head seq-pane-head-row">
        <h2 class="seq-pane-title">自选标的</h2>
        <div class="seq-seg seq-subtabs" role="tablist" aria-label="自选标的子标签">
          <button
            type="button"
            role="tab"
            classList={{ active: subTab() === 'pool' }}
            aria-selected={subTab() === 'pool'}
            onClick={() => setSubTab('pool')}
          >
            股票池与分组
            <span class="seq-subtab-count">{form.watchlist.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            classList={{ active: subTab() === 'config' }}
            aria-selected={subTab() === 'config'}
            onClick={() => setSubTab('config')}
          >
            数据源与默认指标
            <Show when={hasNewBadge('watchlist')}>
              <span class="new-pill">新</span>
            </Show>
          </button>
        </div>
      </div>

      <Show when={subTab() === 'pool'}>
        <div class="card" style={{ margin: '0' }}>
          <div class="card-title-row">
            <h2>自选股票池与仓位</h2>
            <span class="card-badge">共 {form.watchlist.length} 只标的</span>
          </div>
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
            onToast={say}
          />
        </div>
      </Show>

      <Show when={subTab() === 'config'}>
        <DataSourceCard />
        <IndicatorConfigCard />
      </Show>
    </div>
  )
}
