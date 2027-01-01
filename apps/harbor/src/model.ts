import type { Outcome } from '@deckforge/engine'

export const tokens = ['coral', 'jade', 'indigo', 'amber', 'violet', 'azure'] as const
export type Token = (typeof tokens)[number]
export const names: Record<Token, string> = {
  coral: 'Коралл',
  jade: 'Нефрит',
  indigo: 'Сапфир',
  amber: 'Янтарь',
  violet: 'Аметист',
  azure: 'Бирюза',
}
export const sectors = ['Рыбный промысел', 'Пряности', 'Мастерские', 'Ткани'] as const
export const docks = [
  { name: 'Рыбный ряд', sector: 0, price: 8, rent: 3, income: 3 },
  { name: 'Лавка специй', sector: 1, price: 10, rent: 4, income: 4 },
  { name: 'Старая верфь', sector: 2, price: 14, rent: 6, income: 2 },
  { name: 'Шёлковый двор', sector: 3, price: 12, rent: 5, income: 3 },
  { name: 'Устричный бар', sector: 0, price: 12, rent: 5, income: 3 },
  { name: 'Чайный склад', sector: 1, price: 14, rent: 6, income: 2 },
  { name: 'Канатный цех', sector: 2, price: 8, rent: 3, income: 4 },
  { name: 'Парусный цех', sector: 3, price: 10, rent: 4, income: 4 },
  { name: 'Коптильня', sector: 0, price: 10, rent: 4, income: 4 },
  { name: 'Пряный рынок', sector: 1, price: 8, rent: 3, income: 3 },
  { name: 'Медная кузня', sector: 2, price: 12, rent: 5, income: 3 },
  { name: 'Суконная биржа', sector: 3, price: 14, rent: 6, income: 2 },
] as const
export const rounds = 10
export const bids = [0, 3, 6, 9, 12, 15, 18, 21, 24] as const
export type Move = {
  id: string
  kind: 'roll' | 'sail' | 'buy' | 'auction' | 'bid' | 'upgrade' | 'skip'
  label: string
  dock?: number
  bid?: number
}
export type Merchant = {
  id: string
  token: Token
  cash: number
  capital: number
  position: number
}
export type View = {
  viewerId: string
  activeId: string
  phase: 'roll' | 'sail' | 'purchase' | 'upgrade' | 'auction' | 'finished'
  round: number
  players: readonly Merchant[]
  properties: readonly { ownerId: string | null; upgraded: boolean }[]
  dice: readonly number[]
  moves: readonly Move[]
  log: string[]
  outcome: Outcome | null
}
