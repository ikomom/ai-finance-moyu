import type { TabKey } from './settingsMeta'

/** Crisp 15x15 monochrome stroke icon for Settings sidebar tabs. */
export function SettingsTabIcon(props: { tab: TabKey }) {
  return (
    <svg
      class="seq-ico"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.tab === 'watchlist' && <path d="M4 19h16M7 15v-4M12 15V7M17 15v-6" />}
      {props.tab === 'appearance' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3a9 9 0 0 0 0 18" />
        </>
      )}
      {props.tab === 'interaction' && (
        <>
          <path d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="10" cy="12" r="2" />
          <circle cx="18" cy="17" r="2" />
        </>
      )}
      {props.tab === 'alerts' && <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />}
      {props.tab === 'portfolio' && (
        <>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <path d="M3 10h18M8 14h4" />
        </>
      )}
      {props.tab === 'ai' && <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2Z" />}
      {props.tab === 'seats' && (
        <>
          <path d="M4 17l5-5 4 4 7-9" />
          <path d="M16 7h4v4" />
        </>
      )}
      {props.tab === 'storage' && (
        <>
          <ellipse cx="12" cy="6" rx="8" ry="3" />
          <path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
        </>
      )}
      {props.tab === 'system' && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
        </>
      )}
      {props.tab === 'logs' && (
        <>
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        </>
      )}
    </svg>
  )
}

export function BrandTrendIcon() {
  return (
    <svg
      class="seq-ico"
      style={{ width: '13px', height: '13px' }}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M4 16l5-5 4 4 7-8" />
      <path d="M16 7h4v4" />
    </svg>
  )
}

export function SearchIcon() {
  return (
    <svg
      class="seq-ico"
      style={{ width: '13px', height: '13px' }}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

export function WinControlIcon(props: { kind: 'min' | 'max' | 'close' }) {
  return (
    <svg
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.kind === 'min' && <path d="M2 6h8" />}
      {props.kind === 'max' && <rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1.2" />}
      {props.kind === 'close' && <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />}
    </svg>
  )
}
