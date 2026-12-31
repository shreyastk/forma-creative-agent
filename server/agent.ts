import {
  isAgentStopped,
  type AgentRequest,
  type AgentResponseView,
  type AgentResponsesClient,
  type AgentInputContent,
} from '@fal-ai/client'
import { z } from 'zod'
import {
  modes,
  taskFor,
  durations,
  resolutions,
  ratios,
  validLink,
  type Brief,
  type Snapshot,
  type Command,
  type Media,
} from '../shared/types.ts'

export const id = z.string().regex(/^[\w:-]{1,200}$/)
const key = z.uuid()
const kind = z.enum(['image', 'video', 'audio', '3d'])
const selection = z
  .object({
    question_id: id,
    selected_option_ids: z.array(id).max(20),
    text: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((v) => !!v.text || v.selected_option_ids.length > 0)
const answer = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('approval'), decision: z.enum(['approve', 'reject']) }),
  z.object({ kind: z.literal('answers'), answers: z.array(selection).min(1).max(20) }),
])
export const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('read'), id }),
  z.object({ action: z.literal('answer'), id, key, answer, request: id }),
  z.object({ action: z.literal('cancel'), id, key }),
  z.object({
    action: z.literal('create'),
    key,
    brief: z.object({
      prompt: z.string().trim().min(1).max(6000),
      mode: z.enum(modes),
      ratio: z.enum(ratios),
      resolution: z.enum(resolutions).optional(),
      duration: z.literal(durations).optional(),
      endpoint: z
        .string()
        .max(240)
        .regex(/^[\w.-]+(?:\/[\w.-]+)+$/)
        .optional(),
      model: z.string().trim().min(1).max(256).optional(),
      conversation: id.optional(),
      reference: z
        .object({
          kind,
          name: z.string().max(300),
          url: z.string().max(8192),
          artifact: id.optional(),
        })
        .refine((r) => r.artifact || (['image', 'video'].includes(r.kind) && validLink(r.url)))
        .optional(),
    }),
  }),
])
export function requestFor(b: Brief): AgentRequest {
  const output =
    b.mode === 'Audio'
      ? 'Audio. Generate a non-musical sound effect only'
      : b.mode === '3D'
        ? '3D. Return a binary glTF (.glb) model'
        : b.mode
  const text = b.mode === 'Auto' ? b.prompt : 'Requested output: ' + output + '. ' + b.prompt
  const task = taskFor(b.mode, b.reference?.kind === 'image')
  const visual = b.mode !== 'Audio' && b.mode !== '3D'
  const parts: AgentInputContent[] = [{ type: 'input_text', text }]
  const ref = b.reference
  const preferences = {
    ...(!visual || b.ratio === 'Auto' ? {} : { aspect_ratio: b.ratio }),
    ...(visual && b.resolution ? { resolution: b.resolution } : {}),
    ...(b.mode === 'Video' && b.duration ? { duration: b.duration } : {}),
  }
  if (ref) {
    if (ref.artifact) parts.push({ type: 'fal.input_artifact', artifact_id: ref.artifact })
    else if (ref.kind === 'image') parts.push({ type: 'input_image', image_url: ref.url })
    else parts.push({ type: 'input_file', file_url: ref.url })
  }
  return {
    input: [{ role: 'user', content: parts }],
    conversation: b.conversation,
    ...(b.model ? { model: b.model } : {}),
    fal: {
      on_ambiguity: 'ask',
      generation_settings_overrides: {
        reviewBeforeGenerating: true,
        ...(task && b.endpoint ? { preferredModels: { [task]: b.endpoint } } : {}),
        ...(Object.keys(preferences).length ? { preferences } : {}),
      },
    },
  }
}

export async function execute(api: AgentResponsesClient, c: Command) {
  const options = { timeoutMs: 25000, idempotencyKey: c.action === 'read' ? undefined : c.key }
  switch (c.action) {
    case 'create':
      return api.create(requestFor(c.brief), options)
    case 'read':
      return api.retrieve(c.id, options)
    case 'answer':
      return api.answer(c.id, { input_request_id: c.request, answer: c.answer }, options)
    case 'cancel':
      return api.cancel(c.id, options)
  }
}

// SDK convenience properties are getters. Project only the data the UI renders.
export function fileKind(mime: string, url: string, type?: string): Media['kind'] | undefined {
  const format = mime.toLowerCase().split(';')[0].trim()
  if (/^image\/(jpeg|png|webp|avif|gif)$/.test(format)) return 'image'
  if (/^video\/(webm|mp4|quicktime)$/.test(format)) return 'video'
  if (/^audio\/(mpeg|mp3|ogg|wav|x-wav|webm|mp4|flac|aac)$/.test(format)) return 'audio'
  if (
    format === 'model/gltf-binary' ||
    (type === '3d' && format === 'application/octet-stream' && /\.glb(?:[?#]|$)/i.test(url))
  )
    return '3d'
}

export function present(r: AgentResponseView, demo = false): Snapshot {
  const media: Media[] = []
  for (const art of r.artifacts) {
    const files = (art.files ?? []).filter((f) => {
      const kind = fileKind(f.mime_type, f.url, art.media_type)
      return (
        kind &&
        (!art.media_type || kind === art.media_type) &&
        (validLink(f.url) || (demo && /^\/ideas\/[a-z]+\.(webp|mp4|glb|wav)$/.test(f.url)))
      )
    })
    const wanted = files
    const file =
      wanted.find((f) => /^(primary|original|output|main)$/.test(f.role)) ??
      wanted.find((f) => !/thumbnail|preview|poster/.test(f.role)) ??
      wanted[0]
    if (file && !media.some((m) => m.url === file.url))
      media.push({
        artifact: art.id,
        url: file.url,
        kind: fileKind(file.mime_type, file.url, art.media_type)!,
      })
  }
  const ops = r.output.filter((o) => o.type === 'fal.operation')
  const active = ops.findLast((op) => op.status === 'in_progress' || op.status === 'queued')
  const failure = ops.findLast((op) => op.status === 'failed')
  const text =
    r.output
      .filter((item) => item.type === 'message')
      .flatMap((m) => m.content.map((p) => (p.type === 'output_text' ? p.text : p.fallback_text)))
      .join('\n')
      .trim() || r.output_text
  const stage = {
    queued: 'Waiting in queue',
    running: 'Working on your brief',
    cancelling: 'Stopping',
    finished: 'Finished',
    waiting_for_input: 'Waiting for you',
  }
  return {
    id: r.id,
    conversation: r.fal.conversation_id,
    sequence: r.fal.sequence_number,
    status: r.status,
    text,
    media,
    pending: r.pending_inputs,
    stopped: isAgentStopped(r),
    activity: active?.progress?.message || active?.name || stage[r.fal.phase],
    progress:
      active?.progress?.total && active.progress.total > 0
        ? { completed: active.progress.completed, total: active.progress.total }
        : undefined,
    cost: r.usage?.cost && {
      estimated: r.usage.cost.estimated,
      settled: r.usage.cost.settled,
    },
    retryAnswer: !!r.fal.pending_submission,
    error:
      r.fal.pending_submission?.error.message ||
      r.error?.message ||
      (isAgentStopped(r) && r.status !== 'cancelled' ? failure?.error?.message : undefined) ||
      (['failed', 'incomplete'].includes(r.status)
        ? 'The agent stopped before it could finish.'
        : undefined),
  }
}
