import type { AgentAnswer, AgentInputRequest, AgentRequest, AgentResponse } from '@fal-ai/client'

// Local fixtures use the real SDK serialization, response validation and getters.
// Only the HTTP transport changes. This function never opens a network connection.
export function demoTransport(cache?: Pick<Storage, 'getItem' | 'setItem'>): typeof fetch {
  type Job = {
    response: AgentResponse
    medium: 'image' | 'video' | 'audio' | '3d'
    scene: string
    question?: AgentInputRequest
    step: number
  }
  const jobs = new Map<string, Job>()
  const sent = new Map<string, Job>()
  if (cache) {
    try {
      const saved = JSON.parse(cache.getItem('forma:sample-jobs') || '[]') as [string, Job][]
      for (const [id, j] of saved) jobs.set(id, j)
      const keys = JSON.parse(cache.getItem('forma:sample-keys') || '[]') as [string, string][]
      for (const [k, id] of keys) if (jobs.has(id)) sent.set(k, jobs.get(id)!)
    } catch {
      /* Guest storage can be disabled. */
    }
  }
  function keep(map: Map<string, Job>, id: string, job: Job) {
    if (map.size >= 200) map.delete(map.keys().next().value!)
    map.set(id, job)
  }
  function advance(job: Job) {
    const r = job.response
    if (r.fal.phase === 'finished' || r.fal.phase === 'waiting_for_input') return
    r.fal.sequence_number++
    r.status = 'in_progress'
    r.fal.phase = 'running'
    if (job.question) {
      r.fal.phase = 'waiting_for_input'
      r.output = [job.question]
      r.fal.pending_input_ids = [job.question.id]
      return
    }
    job.step++
    if (job.step < 3) {
      r.output = [
        {
          type: 'fal.operation',
          id: 'work',
          kind: 'generation',
          status: 'in_progress',
          artifact_ids: [],
          error: null,
          name: job.step === 1 ? 'Reading your brief' : 'Preparing a sample ' + job.medium,
          progress: { completed: job.step, total: 3 },
        },
      ]
      return
    }
    const [src, mime, description] = {
      video: ['motion.mp4', 'video/mp4', 'clip'],
      image: [job.scene + '.webp', 'image/webp', 'image'],
      audio: ['shore.wav', 'audio/wav', 'sound effect'],
      '3d': ['flacon.glb', 'model/gltf-binary', '3D model'],
    }[job.medium]
    r.status = 'completed'
    r.fal.phase = 'finished'
    r.output = [
      {
        id: 'note',
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [
          {
            type: 'output_text',
            annotations: [],
            text:
              'Here’s a sample ' +
              description +
              ' from the demo library. The local app can use fal to create or edit media.',
          },
        ],
      },
      {
        id: 'sample_' + job.scene + '_' + r.id,
        type: 'fal.artifact',
        revision: 1,
        kind: 'media',
        media_type: job.medium,
        files: [
          {
            role: 'primary',
            url: '/ideas/' + src,
            mime_type: mime,
          },
        ],
      },
    ]
  }
  return async (input, init) => {
    const path = new URL(String(input)).pathname
      .split('/responses')
      .pop()!
      .split('/')
      .filter(Boolean)
    const [id, operation] = path
    const key = new Headers(init?.headers).get('idempotency-key')
    if (key && sent.has(key)) return Response.json(sent.get(key)!.response)
    const body = JSON.parse(String(init?.body ?? '{}'))
    let job = jobs.get(id)
    if (!id && init?.method === 'POST') {
      const b: AgentRequest = body
      const t =
        typeof b.input === 'string'
          ? b.input
          : b.input[0].content
              .filter((p) => p.type === 'input_text')
              .map((p) => p.text)
              .join(' ')
      const content = t.replace(/^Requested output: \w+\. /, '')
      const video =
        t.startsWith('Requested output: Video') ||
        (!t.startsWith('Requested output: Image') &&
          /\b(video|animate|clip|reel|motion|animation)\b/i.test(t))
      const auto = !t.startsWith('Requested output:')
      const medium =
        t.startsWith('Requested output: 3D') || (auto && /\b3d\b/i.test(t))
          ? '3d'
          : t.startsWith('Requested output: Audio') || (auto && /\b(sound|foley|audio)\b/i.test(t))
            ? 'audio'
            : video
              ? 'video'
              : 'image'
      const scene = /perfume|product|amber|bottle/i.test(t)
        ? 'amber'
        : /portrait|fashion|sunglasses/i.test(t)
          ? 'portrait'
          : /\b(car|coast|coastal|drive|sea|coupe|cliff road)\b|coupé/i.test(t)
            ? 'coast'
            : 'orbit'
      const q = { id: crypto.randomUUID(), type: 'fal.input_request', status: 'pending' } as const
      const question: AgentInputRequest | undefined =
        medium === 'video'
          ? {
              ...q,
              kind: 'approval',
              target: { item_id: 'clip', revision: 1 },
              accepted_answers: ['approve', 'reject'],
              prompt:
                'Preview a short motion study? This demo uses a bundled clip and costs nothing.',
            }
          : content.split(/\s+/).length < 4 || /ask me/i.test(t)
            ? {
                ...q,
                kind: 'clarification',
                prompt: 'Let’s narrow down the direction.',
                questions: [
                  {
                    id: 'style',
                    text: 'Which style feels right?',
                    allow_text: true,
                    multiple: false,
                    options: [
                      { id: 'amber', label: 'Product photography' },
                      { id: 'portrait', label: 'Fashion editorial' },
                      { id: 'orbit', label: 'Surreal landscape' },
                    ],
                  },
                ],
              }
            : undefined
      job = {
        scene,
        medium,
        question,
        step: 0,
        response: {
          id: crypto.randomUUID(),
          status: 'queued',
          output: [],
          error: null,
          usage: null,
          fal: {
            conversation_id: b.conversation ?? crypto.randomUUID(),
            phase: 'queued',
            sequence_number: 1,
            pending_input_ids: [],
            final_artifact_ids: [],
          },
        },
      }
      keep(jobs, job.response.id, job)
    } else if (job) {
      const r = job.response
      if (!operation) advance(job)
      else {
        const a: AgentAnswer | undefined = body.answer
        if (operation === 'input' && (!job.question || job.question.id !== body.input_request_id))
          return Response.json({ detail: 'Stale question' }, { status: 409 })
        if (a?.kind === 'answers') {
          const style = a.answers[0].selected_option_ids[0]
          if (['portrait', 'orbit', 'amber'].includes(style)) job.scene = style
        }
        job.question = undefined
        r.fal.pending_input_ids = []
        r.output = []
        r.fal.sequence_number++
        const cancelled =
          operation === 'cancel' || (a?.kind === 'approval' && a.decision === 'reject')
        r.status = cancelled ? 'cancelled' : 'in_progress'
        r.fal.phase = cancelled ? 'finished' : 'running'
      }
    }
    if (!job) return Response.json({ detail: 'Demo session expired' }, { status: 404 })
    if (key) keep(sent, key, job)
    if (cache)
      try {
        cache.setItem('forma:sample-jobs', JSON.stringify([...jobs]))
        cache.setItem(
          'forma:sample-keys',
          JSON.stringify([...sent].map(([k, j]) => [k, j.response.id])),
        )
      } catch {
        /* Continue in memory. */
      }
    return Response.json(job.response)
  }
}
