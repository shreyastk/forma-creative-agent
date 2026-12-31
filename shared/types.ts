import type { AgentAnswer, AgentInputRequest, AgentStatus } from '@fal-ai/client'

export const modes = ['Auto', 'Image', 'Video', 'Audio', '3D'] as const
export const ratios = ['Auto', '1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'] as const
export const resolutions = ['720p', '1080p', '2K', '4K'] as const
export const durations = [4, 5, 6, 8, 10] as const
export type AgentModel = { id: string; label: string }
export type Connection = { models: AgentModel[] }
export type Usage = { totalUsd: number; priced: number; unpriced: number }
export const formats = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'] as const
export const limit = 20 * 1024 * 1024
export type Mode = (typeof modes)[number]
export type Ratio = (typeof ratios)[number]
export type Kind = 'image' | 'video' | 'audio' | '3d'
export type Reference = { name: string; kind: Kind; url: string; artifact?: string }
export type Brief = {
  prompt: string
  mode: Mode
  ratio: Ratio
  resolution?: (typeof resolutions)[number]
  duration?: (typeof durations)[number]
  model?: string
  endpoint?: string
  reference?: Reference
  conversation?: string
}
export type Mutation = { key: string } & (
  | { action: 'create'; brief: Brief }
  | { action: 'answer'; id: string; request: string; answer: AgentAnswer }
  | { action: 'cancel'; id: string }
)
export type Command = Mutation | { action: 'read'; id: string }
export type Media = { kind: Kind; url: string; artifact: string }
export type Snapshot = {
  id: string
  conversation: string
  sequence: number
  status: AgentStatus
  text: string
  activity: string
  progress?: { completed: number; total: number }
  cost?: { estimated?: number | null; settled?: number | null }
  media: Media[]
  pending: AgentInputRequest[]
  stopped: boolean
  error?: string
  retryAnswer: boolean
}
export function validLink(value: string) {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase().replace(/\.$/, '')
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      host.includes('.') &&
      !host.endsWith('.local') &&
      !host.endsWith('.localhost') &&
      !host.endsWith('.internal') &&
      !/^\d+\.\d+\.\d+\.\d+$/.test(host)
    )
  } catch {
    return false
  }
}

export const tasks = [
  'text-to-image',
  'text-to-video',
  'image-to-video',
  'sound-effects',
  'image-to-3d',
] as const
export type Task = (typeof tasks)[number]
export function taskFor(mode: Mode, image = false): Task | undefined {
  if (mode === 'Image' && !image) return 'text-to-image'
  if (mode === 'Video') return image ? 'image-to-video' : 'text-to-video'
  if (mode === 'Audio') return 'sound-effects'
  if (mode === '3D') return 'image-to-3d'
}
export type CatalogItem = { id: string; title: string }
export function mediaPath(url: string) {
  return url.startsWith('/ideas/') ? '.' + url : url
}
