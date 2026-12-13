import { defineRegistry } from '@json-render/vue'
import {
  computed,
  defineComponent,
  h,
  inject,
  ref,
  type Component,
  type ComputedRef,
  type InjectionKey,
  type StyleValue,
  type VNode,
} from 'vue'
import { cardRenderCatalog } from '~~/shared/json-render/card-catalog'
import { findBrandIconMeta, getBrandIconColor } from '~~/shared/utils/brand-icons'
import { getBrandLogoEntry, renderBrandLogoSvg } from '~~/shared/utils/brand-logos'
import {
  CARD_THEMES,
  SOCIAL_PLATFORM_META,
  sanitizeCardImageUrl,
  type CardThemeMeta,
} from '~~/shared/utils/card-themes'
import {
  PUBLIC_UI_STRINGS,
  translateKnownPublicPhrase,
  type PublicLocale,
} from '~~/shared/utils/i18n'

export interface CardJsonRenderContext {
  theme: CardThemeMeta
  isDark: boolean
  locale: PublicLocale
  buttonRadius: string
  isCompact: boolean
  accentColor?: string
  accentStyle?: StyleValue
  preview: boolean
  iconComponent?: Component
  onLinkClick: (event: MouseEvent, url: string, title: string) => void
  onCopyFeedback: (message: string) => void
}

export const CARD_JSON_CONTEXT_KEY: InjectionKey<ComputedRef<CardJsonRenderContext>> = Symbol('redirector-card-json-context')

const DEFAULT_CONTEXT: CardJsonRenderContext = {
  theme: CARD_THEMES.minimal,
  isDark: false,
  locale: 'zh-CN',
  buttonRadius: 'rounded-xl',
  isCompact: false,
  preview: false,
  onLinkClick: () => {},
  onCopyFeedback: () => {},
}

function useCardJsonContext(): CardJsonRenderContext {
  const injected = inject(CARD_JSON_CONTEXT_KEY, null)
  return injected?.value ?? DEFAULT_CONTEXT
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

function formatAudioSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${rem < 10 ? '0' : ''}${rem}`
}

const MediaHeroCoverBox = defineComponent({
  name: 'MediaHeroCoverBox',
  props: {
    coverUrl: { type: String, default: undefined },
    title: { type: String, required: true },
    audioUrl: { type: String, default: undefined },
    audioArtist: { type: String, default: undefined },
    audioTitle: { type: String, default: undefined },
  },
  setup(props) {
    const ctx = computed(() => useCardJsonContext())
    const audioEl = ref<HTMLAudioElement | null>(null)
    const isPlaying = ref(false)
    const currentTime = ref(0)
    const duration = ref(0)

    const progressPercent = computed(() => {
      if (!duration.value || !Number.isFinite(duration.value)) return 0
      return Math.min(100, Math.max(0, (currentTime.value / duration.value) * 100))
    })

    function togglePlay() {
      const el = audioEl.value
      if (!el) return
      if (el.paused) {
        el.play().catch(() => {})
      }
      else {
        el.pause()
      }
    }

    return () => {
      const safeCover = sanitizeCardImageUrl(props.coverUrl)
      const safeAudio = sanitizeCardImageUrl(props.audioUrl)
      const initials = (props.title || 'R').trim().slice(0, 2).toUpperCase()
      const c = ctx.value
      const uiStrings = PUBLIC_UI_STRINGS[c.locale] ?? PUBLIC_UI_STRINGS['zh-CN']

      const children: Array<VNode | null> = [
        safeCover
          ? h('img', {
              src: safeCover,
              alt: props.title,
              class: 'size-full object-cover',
              loading: 'eager',
              decoding: 'async',
            })
          : h('div', {
              class: 'flex size-full flex-col items-center justify-center gap-2 text-white',
              style: { background: c.accentColor || 'var(--rc-avatar-bg, #18181b)' },
            }, [
              renderIcon(c, 'i-lucide-disc-3', 'size-12 opacity-90'),
              h('span', { class: 'text-lg font-bold tracking-tight' }, initials),
            ]),
      ]

      if (safeAudio) {
        children.push(
          h('audio', {
            ref: audioEl,
            src: safeAudio,
            preload: 'metadata',
            onTimeupdate: () => { currentTime.value = audioEl.value?.currentTime || 0 },
            onLoadedmetadata: () => { duration.value = audioEl.value?.duration || 0 },
            onPlay: () => { isPlaying.value = true },
            onPause: () => { isPlaying.value = false },
            onEnded: () => { isPlaying.value = false; currentTime.value = 0 },
          }),
          h('div', { class: 'absolute inset-x-0 top-0 h-[2.5px] bg-white/15' }, [
            h('div', {
              class: 'h-full transition-[width] duration-150',
              style: {
                width: `${progressPercent.value}%`,
                backgroundColor: c.accentColor || '#ffffff',
              },
            }),
          ]),
          h('div', { class: 'pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2' }, [
            (props.audioArtist || props.audioTitle)
              ? h('div', { class: 'max-w-[66%] rounded-lg border border-white/12 bg-black/50 px-2.5 py-1 text-left text-white backdrop-blur-md' }, [
                  props.audioArtist
                    ? h('p', { class: 'truncate text-[10px] font-medium leading-tight opacity-85' }, props.audioArtist)
                    : null,
                  props.audioTitle
                    ? h('p', { class: 'mt-0.5 truncate text-[11px] font-semibold leading-tight' }, props.audioTitle)
                    : null,
                ])
              : h('span'),
            h('span', { class: 'rounded-full border border-white/12 bg-black/50 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-md' }, formatAudioSeconds(currentTime.value)),
          ]),
          h('button', {
            type: 'button',
            'aria-label': isPlaying.value ? uiStrings.pausePreview : uiStrings.playPreview,
            class: [
              'absolute left-1/2 top-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border text-white backdrop-blur-md transition-all duration-200 hover:scale-[1.07] active:scale-95',
              isPlaying.value
                ? 'border-white/25 bg-zinc-950/42 hover:border-white/40 hover:bg-zinc-950/65'
                : 'border-white/25 bg-zinc-950/55 hover:border-white/40 hover:bg-zinc-950/72',
            ],
            style: {
              boxShadow: '0 10px 26px -4px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.22)',
            },
            onClick: togglePlay,
          }, [
            isPlaying.value
              ? h('svg', { width: '18', height: '18', viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true' }, [
                  h('rect', { x: '6.5', y: '5', width: '4', height: '14', rx: '1.4' }),
                  h('rect', { x: '13.5', y: '5', width: '4', height: '14', rx: '1.4' }),
                ])
              : h('svg', { width: '19', height: '19', viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true' }, [
                  h('path', { d: 'M6.5 6.3C6.5 4.95 7.98 4.12 9.13 4.82L18.88 10.52C20.01 11.18 20.01 12.82 18.88 13.48L9.13 19.18C7.98 19.88 6.5 19.05 6.5 17.7Z' }),
                ]),
          ]),
        )
      }

      return h('div', {
        class: [
          'redirector-avatar relative overflow-hidden rounded-xl shadow-[0_18px_40px_-10px_rgba(0,0,0,0.3)]',
          c.preview ? 'size-[196px]' : 'size-[216px]',
        ],
      }, children)
    }
  },
})

function renderIcon(ctx: CardJsonRenderContext, name: string | null | undefined, className: string): VNode | null {
  if (!name) return null
  if (ctx.iconComponent) {
    return h(ctx.iconComponent, { name, class: className })
  }
  return h('span', { class: [name, className], 'aria-hidden': 'true' })
}

const STACK_GAP_CLASS = {
  xs: 'gap-2',
  sm: 'gap-2.5',
  md: 'gap-4',
  lg: 'gap-6',
} as const

const STACK_ALIGN_CLASS = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
} as const

const GRID_COLS_CLASS = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
} as const

const GRID_GAP_CLASS = {
  xs: 'gap-2',
  sm: 'gap-3',
  md: 'gap-4',
} as const

const SECTION_PADDING_CLASS = {
  sm: 'p-3.5',
  md: 'p-4',
  lg: 'p-5',
} as const

const TEXT_ALIGN_CLASS = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
} as const

const IMAGE_ASPECT_CLASS = {
  wide: 'aspect-video',
  square: 'aspect-square',
  auto: 'aspect-auto',
} as const

export function createCardJsonRegistry() {
  return defineRegistry(cardRenderCatalog, {
    components: {
      Stack: ({ props, slots }) => {
        const direction = props.direction === 'horizontal' ? 'flex-row flex-wrap' : 'flex-col'
        const gap = STACK_GAP_CLASS[props.gap ?? 'md']
        const align = STACK_ALIGN_CLASS[props.align ?? 'stretch']
        return h('div', {
          class: ['flex w-full', direction, gap, align],
        }, slots.default?.())
      },

      Grid: ({ props, slots }) => {
        const cols = GRID_COLS_CLASS[props.columns ?? 2]
        const gap = GRID_GAP_CLASS[props.gap ?? 'sm']
        return h('div', {
          class: ['grid w-full', cols, gap],
        }, slots.default?.())
      },

      Section: ({ props, slots }) => {
        const ctx = useCardJsonContext()
        const padding = SECTION_PADDING_CLASS[props.padding ?? 'md']
        const surfaceClass = props.variant === 'outline'
          ? 'border border-current/15 bg-transparent'
          : props.variant === 'accent'
            ? 'border border-current/15 bg-current/[0.06]'
            : 'border border-current/10 bg-current/[0.03]'

        const headerNodes: VNode[] = []
        if (props.title) {
          headerNodes.push(h('h2', {
            class: ['text-sm font-semibold tracking-tight', ctx.theme.titleClass],
          }, props.title))
        }
        if (props.subtitle) {
          headerNodes.push(h('p', {
            class: ['text-xs mt-0.5', ctx.theme.subtitleClass],
          }, props.subtitle))
        }

        return h('section', {
          class: ['w-full rounded-2xl', surfaceClass, padding],
        }, [
          headerNodes.length > 0 ? h('div', { class: 'mb-3' }, headerNodes) : null,
          slots.default?.(),
        ])
      },

      ProfileHeader: ({ props }) => {
        const ctx = useCardJsonContext()
        const isLeft = props.align === 'left'
        const initials = (props.title || 'R').trim().slice(0, 2).toUpperCase()
        const avatarSize = ctx.isCompact ? 'size-14' : 'size-18'

        const avatarNode = props.avatarUrl
          ? h('img', {
              src: props.avatarUrl,
              alt: props.title,
              class: ['rounded-full object-cover ring-2 ring-black/5 dark:ring-white/15 shrink-0', avatarSize],
              loading: 'eager',
              decoding: 'async',
            })
          : h('div', {
              class: [
                'flex items-center justify-center rounded-full font-semibold tracking-tight ring-2 ring-black/5 shrink-0',
                avatarSize,
                ctx.isCompact ? 'text-base' : 'text-lg',
                ctx.theme.socialClass,
              ],
              style: ctx.accentColor ? { backgroundColor: ctx.accentColor, color: '#ffffff' } : undefined,
            }, initials)

        const titleRow = h('div', {
          class: ['flex flex-wrap items-center gap-2', isLeft ? 'justify-start' : 'justify-center'],
        }, [
          h('h1', {
            class: ['font-bold tracking-tight', ctx.isCompact ? 'text-xl' : 'text-2xl', ctx.theme.titleClass],
          }, props.title),
          props.badge
            ? h('span', {
                class: ['inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium', ctx.theme.badgeClass],
              }, props.badge)
            : null,
        ])

        const textBlock = h('div', { class: 'min-w-0 space-y-1' }, [
          titleRow,
          props.subtitle
            ? h('p', { class: ['text-sm font-medium', ctx.theme.subtitleClass] }, props.subtitle)
            : null,
          props.bio
            ? h('p', {
                class: [
                  'text-sm leading-relaxed whitespace-pre-line pt-1',
                  isLeft ? '' : 'mx-auto max-w-sm',
                  ctx.theme.bioClass,
                ],
              }, props.bio)
            : null,
        ])

        return h('header', {
          class: [
            'flex w-full',
            isLeft ? 'flex-row items-start text-left gap-3.5' : 'flex-col items-center text-center gap-3',
          ],
        }, [avatarNode, textBlock])
      },

      SocialBar: ({ props }) => {
        const ctx = useCardJsonContext()
        const alignClass = props.align === 'left' ? 'justify-start' : 'justify-center'

        return h('div', {
          class: ['flex flex-wrap items-center gap-2', alignClass],
        }, props.items.map((social, idx) => {
          const meta = SOCIAL_PLATFORM_META[social.platform]
          const label = social.label || meta?.label || social.platform
          const external = isExternalUrl(social.url)
          return h('a', {
            key: `${social.platform}-${idx}`,
            href: ctx.preview ? undefined : social.url,
            target: ctx.preview || !external ? undefined : '_blank',
            rel: external ? 'noopener noreferrer' : undefined,
            'aria-label': label,
            title: label,
            class: [
              'inline-flex size-9 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95',
              ctx.theme.socialClass,
              ctx.preview ? 'cursor-default' : 'cursor-pointer',
            ],
            onClick: (event: MouseEvent) => ctx.onLinkClick(event, social.url, label),
          }, [renderIcon(ctx, meta?.icon || 'i-lucide-globe', 'size-4')])
        }))
      },

      LinkButton: ({ props }) => {
        const ctx = useCardJsonContext()
        const external = isExternalUrl(props.url)
        const highlight = Boolean(props.highlight)

        return h('a', {
          href: ctx.preview ? undefined : props.url,
          target: ctx.preview || !external ? undefined : '_blank',
          rel: external ? 'noopener noreferrer' : undefined,
          class: [
            'group relative flex w-full items-center gap-3.5 px-4 transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0',
            ctx.buttonRadius,
            ctx.isCompact ? 'py-2.5' : 'py-3.5',
            highlight ? ctx.theme.linkHighlightClass : ctx.theme.linkClass,
            ctx.preview ? 'cursor-default' : 'cursor-pointer',
          ],
          style: highlight && ctx.accentStyle ? ctx.accentStyle : undefined,
          onClick: (event: MouseEvent) => ctx.onLinkClick(event, props.url, props.title),
        }, [
          h('span', {
            class: 'flex size-9 shrink-0 items-center justify-center rounded-lg bg-black/5 dark:bg-white/10',
          }, [renderIcon(ctx, props.icon || 'i-lucide-arrow-up-right', 'size-4.5')]),
          h('span', { class: 'min-w-0 flex-1 text-left' }, [
            h('span', { class: 'flex items-center gap-2' }, [
              h('span', { class: 'truncate text-sm font-semibold leading-snug' }, props.title),
              props.badge
                ? h('span', {
                    class: [
                      'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                      highlight ? 'bg-white/20 text-white' : ctx.theme.badgeClass,
                    ],
                  }, props.badge)
                : null,
            ]),
            props.subtitle
              ? h('span', { class: 'mt-0.5 block truncate text-xs opacity-75' }, props.subtitle)
              : null,
          ]),
          renderIcon(ctx, 'i-lucide-chevron-right', 'size-4 shrink-0 opacity-50 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:opacity-90'),
        ])
      },

      LinkTile: ({ props }) => {
        const ctx = useCardJsonContext()
        const external = isExternalUrl(props.url)
        const accent = Boolean(props.accent)

        return h('a', {
          href: ctx.preview ? undefined : props.url,
          target: ctx.preview || !external ? undefined : '_blank',
          rel: external ? 'noopener noreferrer' : undefined,
          class: [
            'group flex h-full flex-col justify-between gap-2.5 rounded-2xl p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5',
            accent ? ctx.theme.linkHighlightClass : ctx.theme.linkClass,
            ctx.preview ? 'cursor-default' : 'cursor-pointer',
          ],
          style: accent && ctx.accentStyle ? ctx.accentStyle : undefined,
          onClick: (event: MouseEvent) => ctx.onLinkClick(event, props.url, props.title),
        }, [
          h('div', { class: 'flex items-center justify-between gap-2' }, [
            h('span', {
              class: 'flex size-8 shrink-0 items-center justify-center rounded-lg bg-black/5 dark:bg-white/10',
            }, [renderIcon(ctx, props.icon || 'i-lucide-arrow-up-right', 'size-4')]),
            props.badge
              ? h('span', {
                  class: [
                    'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                    accent ? 'bg-white/20 text-white' : ctx.theme.badgeClass,
                  ],
                }, props.badge)
              : renderIcon(ctx, 'i-lucide-arrow-up-right', 'size-3.5 opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5'),
          ]),
          h('div', { class: 'min-w-0' }, [
            h('p', { class: 'truncate text-sm font-semibold leading-snug' }, props.title),
            props.description
              ? h('p', { class: 'mt-0.5 line-clamp-2 text-xs opacity-75 leading-relaxed' }, props.description)
              : null,
          ]),
        ])
      },

      Metric: ({ props }) => {
        const ctx = useCardJsonContext()
        return h('div', {
          class: 'flex flex-col justify-between rounded-2xl border border-current/10 bg-current/[0.03] px-3.5 py-3 text-left',
        }, [
          h('div', { class: 'flex items-center justify-between gap-1.5' }, [
            h('span', { class: ['truncate text-[11px] font-medium', ctx.theme.subtitleClass] }, props.label),
            props.icon ? renderIcon(ctx, props.icon, 'size-3.5 shrink-0 opacity-70') : null,
          ]),
          h('p', { class: ['mt-1.5 text-lg font-bold tracking-tight', ctx.theme.titleClass] }, props.value),
          props.hint
            ? h('p', { class: ['mt-0.5 truncate text-[11px]', ctx.theme.footerClass] }, props.hint)
            : null,
        ])
      },

      Callout: ({ props }) => {
        const ctx = useCardJsonContext()
        const toneClass = props.tone === 'success'
          ? 'border-emerald-500/30 bg-emerald-500/10'
          : props.tone === 'warning'
            ? 'border-amber-500/30 bg-amber-500/10'
            : props.tone === 'accent'
              ? 'border-indigo-500/30 bg-indigo-500/10'
              : 'border-current/15 bg-current/[0.04]'

        return h('div', {
          class: ['flex items-start gap-3 rounded-2xl border px-3.5 py-3 text-left', toneClass],
        }, [
          props.icon
            ? h('span', { class: 'mt-0.5 shrink-0 opacity-85' }, [renderIcon(ctx, props.icon, 'size-4')])
            : null,
          h('div', { class: 'min-w-0 flex-1' }, [
            h('p', { class: ['text-xs font-semibold leading-snug', ctx.theme.titleClass] }, props.title),
            props.body
              ? h('p', { class: ['mt-0.5 text-xs leading-relaxed opacity-85', ctx.theme.bioClass] }, props.body)
              : null,
          ]),
        ])
      },

      Text: ({ props }) => {
        const ctx = useCardJsonContext()
        const alignClass = TEXT_ALIGN_CLASS[props.align ?? 'left']
        const variantClass = props.variant === 'heading'
          ? ['text-base font-bold tracking-tight', ctx.theme.titleClass]
          : props.variant === 'subheading'
            ? ['text-sm font-semibold', ctx.theme.subtitleClass]
            : props.variant === 'muted'
              ? ['text-xs', ctx.theme.footerClass]
              : ['text-sm leading-relaxed whitespace-pre-line', ctx.theme.bioClass]

        return h('p', { class: [alignClass, ...variantClass] }, props.content)
      },

      BadgeGroup: ({ props }) => {
        const ctx = useCardJsonContext()
        const alignClass = props.align === 'center' ? 'justify-center' : 'justify-start'

        return h('div', {
          class: ['flex flex-wrap items-center gap-1.5', alignClass],
        }, props.items.map((item, idx) => h('span', {
          key: `${item.label}-${idx}`,
          class: [
            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
            item.tone === 'accent' ? ctx.theme.linkHighlightClass : ctx.theme.badgeClass,
          ],
          style: item.tone === 'accent' && ctx.accentStyle ? ctx.accentStyle : undefined,
        }, [
          item.icon ? renderIcon(ctx, item.icon, 'size-3') : null,
          item.label,
        ])))
      },

      ImageCard: ({ props }) => {
        const ctx = useCardJsonContext()
        const aspectClass = IMAGE_ASPECT_CLASS[props.aspect ?? 'wide']
        const content = [
          h('img', {
            src: props.src,
            alt: props.alt,
            class: ['w-full object-cover', aspectClass],
            loading: 'lazy',
            decoding: 'async',
          }),
          props.caption
            ? h('div', { class: ['px-3.5 py-2 text-xs font-medium text-left', ctx.theme.bioClass] }, props.caption)
            : null,
        ]

        if (props.href) {
          const external = isExternalUrl(props.href)
          return h('a', {
            href: ctx.preview ? undefined : props.href,
            target: ctx.preview || !external ? undefined : '_blank',
            rel: external ? 'noopener noreferrer' : undefined,
            class: [
              'block overflow-hidden rounded-2xl border border-current/10 transition-transform duration-150 hover:-translate-y-0.5',
              ctx.preview ? 'cursor-default' : 'cursor-pointer',
            ],
            onClick: (event: MouseEvent) => ctx.onLinkClick(event, props.href!, props.caption || props.alt),
          }, content)
        }

        return h('figure', {
          class: 'overflow-hidden rounded-2xl border border-current/10',
        }, content)
      },

      Divider: ({ props }) => {
        const ctx = useCardJsonContext()
        if (!props.label) {
          return h('hr', { class: 'my-1 w-full border-t border-current/10' })
        }
        return h('div', { class: 'flex w-full items-center gap-3 py-0.5' }, [
          h('span', { class: 'h-px flex-1 bg-current/12' }),
          h('span', { class: ['text-[11px] font-medium tracking-wide uppercase', ctx.theme.footerClass] }, props.label),
          h('span', { class: 'h-px flex-1 bg-current/12' }),
        ])
      },

      ActionButton: ({ props, emit }) => {
        const ctx = useCardJsonContext()
        const variantClass = props.variant === 'solid'
          ? ctx.theme.linkHighlightClass
          : props.variant === 'outline'
            ? 'border border-current/20 bg-transparent hover:bg-current/[0.05]'
            : ctx.theme.linkClass

        return h('button', {
          type: 'button',
          class: [
            'flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer',
            ctx.buttonRadius,
            variantClass,
          ],
          style: props.variant === 'solid' && ctx.accentStyle ? ctx.accentStyle : undefined,
          onClick: () => emit('press'),
        }, [
          h('span', { class: 'flex min-w-0 items-center gap-3' }, [
            props.icon
              ? h('span', { class: 'flex size-8 shrink-0 items-center justify-center rounded-lg bg-black/5 dark:bg-white/10' }, [
                  renderIcon(ctx, props.icon, 'size-4'),
                ])
              : null,
            h('span', { class: 'min-w-0' }, [
              h('span', { class: 'block truncate text-sm font-semibold leading-snug' }, props.label),
              props.hint
                ? h('span', { class: 'block truncate text-xs opacity-70' }, props.hint)
                : null,
            ]),
          ]),
          renderIcon(ctx, 'i-lucide-mouse-pointer-click', 'size-4 shrink-0 opacity-50'),
        ])
      },

      MediaHero: ({ props }) => {
        const ctx = useCardJsonContext()
        const isLeft = props.align === 'left'
        const localizedSubtitle = props.subtitle
          ? translateKnownPublicPhrase(props.subtitle, ctx.locale)
          : null
        const localizedBadge = props.badge
          ? translateKnownPublicPhrase(props.badge, ctx.locale)
          : null

        return h('header', {
          class: ['flex w-full flex-col', isLeft ? 'items-start text-left' : 'items-center text-center'],
        }, [
          h(MediaHeroCoverBox, {
            coverUrl: props.coverUrl ?? undefined,
            title: props.title,
            audioUrl: props.audioUrl ?? undefined,
            audioArtist: props.audioArtist ?? undefined,
            audioTitle: props.audioTitle ?? undefined,
          }),
          h('div', { class: ['mt-4 flex w-full flex-col px-1', isLeft ? 'items-start' : 'items-center'] }, [
            localizedBadge
              ? h('span', {
                  class: ['rc-badge mb-1.5 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold', ctx.theme.badgeClass],
                }, localizedBadge)
              : null,
            h('h1', {
              class: ['redirector-title whitespace-pre-line text-[20px] font-extrabold leading-snug tracking-tight', ctx.theme.titleClass],
            }, props.title),
            localizedSubtitle
              ? h('p', {
                  class: ['redirector-subtitle mt-1 text-[13px] font-medium opacity-80', ctx.theme.subtitleClass],
                }, localizedSubtitle)
              : null,
          ]),
        ])
      },

      ServiceList: ({ props, slots }) => {
        const ctx = useCardJsonContext()
        const variant = props.variant ?? 'card'
        const surfaceClass = variant === 'plain'
          ? 'bg-transparent'
          : variant === 'glass'
            ? (ctx.isDark
                ? 'border border-white/14 bg-zinc-900/72 backdrop-blur-xl shadow-[0_14px_36px_-8px_rgba(0,0,0,0.45)]'
                : 'border border-white/80 bg-white/80 backdrop-blur-xl shadow-[0_14px_36px_-8px_rgba(15,23,42,0.14)]')
            : (ctx.isDark
                ? 'border border-white/10 bg-zinc-900/92 shadow-[0_14px_36px_-8px_rgba(0,0,0,0.45)]'
                : 'border border-slate-900/[0.06] bg-white shadow-[0_14px_36px_-8px_rgba(15,23,42,0.14)]')

        return h('section', {
          class: ['w-full overflow-hidden rounded-[14px]', surfaceClass],
        }, [
          props.title
            ? h('div', {
                class: ['border-b border-current/10 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider opacity-70', ctx.theme.titleClass],
              }, props.title)
            : null,
          h('nav', {
            'aria-label': props.title || 'Music & Media Services',
            class: 'rc-sl-list flex flex-col',
          }, slots.default?.()),
        ])
      },

      ServiceRow: ({ props }) => {
        const ctx = useCardJsonContext()
        const external = isExternalUrl(props.url)
        const safeLogo = sanitizeCardImageUrl(props.logoUrl)
        const brandSvg = !safeLogo ? renderBrandLogoSvg(props.brandLogo, ctx.isDark) : null
        const iconColor = !props.highlight ? getBrandIconColor(props.icon ?? undefined, ctx.isDark) : undefined
        const rawCta = props.actionText?.trim()
          || getBrandLogoEntry(props.brandLogo)?.defaultActionText
          || findBrandIconMeta(props.icon ?? undefined)?.defaultActionText
          || '播放'
        const ctaLabel = translateKnownPublicPhrase(rawCta, ctx.locale)

        const leftChildren: Array<VNode | null> = []
        if (safeLogo) {
          leftChildren.push(
            h('img', {
              src: safeLogo,
              alt: props.title,
              class: 'h-7 max-w-[155px] shrink-0 object-contain',
              loading: 'lazy',
              decoding: 'async',
            }),
          )
          if (props.badge) {
            leftChildren.push(h('span', { class: 'rc-badge shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold' }, props.badge))
          }
        }
        else if (brandSvg) {
          leftChildren.push(
            h('span', { class: 'flex min-w-0 flex-col items-start' }, [
              h('span', {
                class: 'rc-brand-wordmark inline-flex h-7 max-w-[175px] shrink-0 items-center',
                innerHTML: brandSvg,
              }),
              props.subtitle
                ? h('span', { class: 'mt-0.5 block max-w-full truncate text-[11px] opacity-65' }, props.subtitle)
                : null,
            ]),
          )
          if (props.badge) {
            leftChildren.push(h('span', { class: 'rc-badge shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold' }, props.badge))
          }
        }
        else {
          leftChildren.push(
            h('span', {
              class: 'flex size-8 shrink-0 items-center justify-center',
              style: iconColor ? { color: iconColor } : undefined,
            }, [renderIcon(ctx, props.icon || 'i-lucide-music', 'size-6')]),
            h('span', { class: 'min-w-0 flex-1 text-left' }, [
              h('span', { class: 'flex items-center gap-1.5' }, [
                h('span', { class: 'truncate text-[15px] font-bold tracking-tight' }, props.title),
                props.badge
                  ? h('span', { class: 'rc-badge shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold' }, props.badge)
                  : null,
              ]),
              props.subtitle
                ? h('span', { class: 'block truncate text-[11px] opacity-65' }, props.subtitle)
                : null,
            ]),
          )
        }

        const ctaRadiusClass = ctx.buttonRadius === 'rounded-full'
          ? '!rounded-full'
          : ctx.buttonRadius === 'rounded-md'
            ? '!rounded-[4px]'
            : ''

        return h('a', {
          href: ctx.preview ? undefined : props.url,
          target: ctx.preview || !external ? undefined : '_blank',
          rel: external ? 'noopener noreferrer' : undefined,
          class: [
            'redirector-link rc-sl-row group flex items-center justify-between gap-3 px-4 py-3.5 transition-colors duration-150',
            ctx.preview ? 'cursor-default' : 'cursor-pointer',
          ],
          onClick: (event: MouseEvent) => ctx.onLinkClick(event, props.url, props.title),
        }, [
          h('span', { class: 'flex min-w-0 flex-1 items-center gap-3' }, leftChildren),
          h('span', {
            class: [
              'rc-sl-cta shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all duration-150',
              props.highlight ? 'is-highlight' : '',
              ctaRadiusClass,
            ],
            style: props.highlight && ctx.accentStyle ? ctx.accentStyle : undefined,
          }, ctaLabel),
        ])
      },
    },
    actions: {
      copy_text: async () => {},
      open_url: async () => {},
    },
  })
}
