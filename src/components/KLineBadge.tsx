//! Dual-core tactical judgment badge for daily K-line mode.
//!
//! Complies with AGENTS.md §11 (isolated module, <=300 lines).

import { KLineBadgePopover } from './KLineBadgePopover'
import { BaseBadge } from './badge'
import { useAiDecision } from '../services/useAiDecision'
import { diagnoseExpma } from '../utils/expma'
import type { KLineData, Quote, Snapshot } from '../types'

export interface KLineBadgeProps {
  kline?: KLineData | null
  quote?: Quote | null
  snapshot?: Snapshot | null
  compact?: boolean
  showDetails?: boolean
  expmaPeriods?: [number, number]
}

export function KLineBadge(props: KLineBadgeProps) {
  const k = () => props.kline
  const q = () => props.quote
  const lastBar = () => {
    const bars = k()?.bars
    return bars && bars.length > 0 ? bars[bars.length - 1] : null
  }

  const ai = useAiDecision(
    () => props.quote,
    () => props.snapshot,
    () => props.kline,
    'kline'
  )

  const aiResult = () => {
    const res = ai.result()
    return res && props.quote?.code && res.code === props.quote.code ? res : null
  }
  const isAiActive = () => ai.isEnabled() && Boolean(aiResult())

  const badgeInfo = () => {
    const data = k()
    if (!data) {
      return {
        prefix: '● 均线',
        action: '加载中',
        fullLabel: '● 均线 · 加载中',
        compactLabel: '均线(加载)',
        tone: 'neutral' as const,
        comment: '正在拉取前复权日K线及均线指标...',
      }
    }

    const b = lastBar()
    const j = b?.j ?? 50
    const m5 = b?.ma5
    const p = q()?.price ?? b?.close ?? 0

    let prefix = '● 观望蓄势'
    let action = data.klineAction || '观望蓄势'
    let compactLabel = '蓄势'
    let tone: 'bull' | 'bear' | 'warn' | 'neutral' =
      (data.klineTone as 'bull' | 'bear' | 'warn' | 'neutral') || 'neutral'

    if (j > 100) {
      prefix = '⚡ 逢高止盈'
      action = '逢高止盈'
      compactLabel = '止盈'
      tone = 'warn'
    } else if (j < 10) {
      prefix = '▲ 谨防杀跌'
      action = '谨防杀跌'
      compactLabel = '防跌'
      tone = 'neutral'
    } else {
      switch (data.maSignal) {
        case 'bull_aligned':
          prefix = '▲ 顺势看多'
          action = '顺势看多'
          compactLabel = '看多'
          tone = 'bull'
          break
        case 'above_ma20':
          if (m5 && p < m5) {
            prefix = '▲ 观察支撑'
            action = '观察支撑'
            compactLabel = '支撑'
            tone = 'bull'
          } else {
            prefix = '▲ 顺势持股'
            action = '顺势持股'
            compactLabel = '持股'
            tone = 'bull'
          }
          break
        case 'below_ma20':
          prefix = '❄️ 防守控仓'
          action = '防守控仓'
          compactLabel = '控仓'
          tone = 'bear'
          break
        case 'bear_aligned':
          prefix = '❄️ 严格止损'
          action = '严格止损'
          compactLabel = '止损'
          tone = 'bear'
          break
        default:
          prefix = '● 观望蓄势'
          action = '观望蓄势'
          compactLabel = '蓄势'
          tone = 'neutral'
          break
      }
    }

    return {
      prefix,
      action,
      fullLabel: prefix,
      compactLabel,
      tone,
      comment: data.maComment || '日线均线处于平稳运行状态。',
    }
  }

  const bias20 = () => {
    const b = lastBar()
    const p = q()?.price ?? b?.close
    if (p && b?.ma20 && b.ma20 > 0) {
      return ((p - b.ma20) / b.ma20) * 100
    }
    return null
  }

  const bias5 = () => {
    const b = lastBar()
    const p = q()?.price ?? b?.close
    if (p && b?.ma5 && b.ma5 > 0) {
      return ((p - b.ma5) / b.ma5) * 100
    }
    return null
  }

  const expmaDiag = () => {
    const bars = k()?.bars
    if (!bars || bars.length === 0) return null
    const p = q()?.price ?? bars[bars.length - 1].close
    return diagnoseExpma(bars, p, props.expmaPeriods ?? [12, 50])
  }

  const tone = (): 'bull' | 'bear' | 'warn' | 'neutral' => {
    if (!isAiActive()) return badgeInfo().tone
    const act = aiResult()!.action.toLowerCase()
    if (
      act.includes('buy') ||
      act.includes('hold') ||
      act.includes('support') ||
      act.includes('bounce') ||
      act.includes('做多')
    ) {
      return 'bull'
    }
    if (act.includes('profit') || act.includes('止盈')) return 'warn'
    if (act.includes('loss') || act.includes('stop') || act.includes('止损') || act.includes('清仓')) {
      return 'bear'
    }
    return badgeInfo().tone
  }

  const badgeText = () => {
    if (props.compact) {
      if (isAiActive()) {
        const clean = aiResult()!.actionLabel.replace(/[【】]/g, '')
        return clean.slice(0, 2)
      }
      return badgeInfo().compactLabel
    }

    if (isAiActive()) {
      const clean = aiResult()!.actionLabel.replace(/[【】]/g, '')
      const icon = badgeInfo().prefix.split(' ')[0] || '●'
      return `${icon} ${clean}`
    }

    // 始终零延迟呈现底层确定性量化决策，绝不阻塞显示“研判中...”
    return badgeInfo().fullLabel
  }

  return (
    <BaseBadge
      label={badgeText()}
      tone={tone()}
      compact={props.compact}
      showDetails={props.showDetails}
      title={props.compact ? `${badgeText()}\n${aiResult()?.rawSummary || badgeInfo().comment}` : undefined}
      popover={(ref) => (
        <KLineBadgePopover
          ref={ref}
          label={isAiActive() ? badgeText().split(' · ')[0] : badgeInfo().prefix}
          action={
            isAiActive()
              ? badgeText().split(' · ')[1] || aiResult()!.actionLabel.replace(/[【】]/g, '')
              : badgeInfo().action
          }
          tone={tone()}
          comment={aiResult()?.rawSummary || badgeInfo().comment}
          lastBar={lastBar()}
          bias20={bias20()}
          bias5={bias5()}
          expmaDiag={expmaDiag()}
          kdjStatus={k()?.kdjStatus ?? null}
          support={k()?.support ?? null}
          resistance={k()?.resistance ?? null}
          aiResult={aiResult()}
          aiLoading={ai.loading()}
          onRefresh={() => ai.runDecision(true)}
        />
      )}
    />
  )
}
