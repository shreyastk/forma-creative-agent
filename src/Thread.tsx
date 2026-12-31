import { createContext, useContext } from 'react'
import { createLibrary, defineComponent, Renderer } from '@openuidev/react-lang'
import { z } from 'zod/v4'
import { mediaPath } from '../shared/types'
import { Preview3D } from './Tools'
import { useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Clapperboard,
  Copy,
  Download,
  Maximize2,
  RotateCw,
  ScanLine,
  Square,
} from 'lucide-react'
import type { AgentAnswer, AgentInputRequest } from '@fal-ai/client'
import type { Media } from '../shared/types'
import type { Studio, Turn } from './studio'
import type { Seed } from './Composer'
import { CostSummary, dollars } from './Connection'

type Ask = { input: AgentInputRequest; answer: (a: AgentAnswer, label: string) => void }
const FormContext = createContext<Ask | null>(null)
// Only select from two trusted form types. Prompts and option text are React text,
// never interpolated into executable OpenUI source.
const Clarify = defineComponent({
  name: 'Clarify',
  description: 'Answer a pending question',
  props: z.object({}),
  component: () => {
    const request = useContext(FormContext)
    return request?.input.kind === 'clarification' ? <Question {...request} /> : null
  },
})
const Approval = defineComponent({
  name: 'Approval',
  description: 'Review an action before generation',
  props: z.object({}),
  component: () => {
    const request = useContext(FormContext)
    return request?.input.kind === 'approval' ? <Question {...request} /> : null
  },
})
const library = createLibrary({ components: [Clarify, Approval] })
function InputForm(request: Ask) {
  return (
    <FormContext.Provider value={request}>
      <Renderer
        library={library}
        isStreaming={false}
        response={request.input.kind === 'approval' ? 'root = Approval()' : 'root = Clarify()'}
      />
    </FormContext.Provider>
  )
}
function Question({ input, answer }: Ask) {
  const [choices, choose] = useState<Record<string, string[]>>({})
  const [free, type] = useState<Record<string, string>>({})
  if (input.kind === 'approval')
    return (
      <div className="ask">
        <strong>{input.prompt}</strong>
        <div className="actions">
          {input.accepted_answers.map((d) => (
            <button
              key={d}
              className={d === 'approve' ? 'primary' : ''}
              onClick={() =>
                answer({ kind: 'approval', decision: d }, d === 'approve' ? 'Approved' : 'Declined')
              }
            >
              {d === 'approve' ? 'Approve' : 'Decline'}
            </button>
          ))}
        </div>
      </div>
    )
  const answers = input.questions.map((q) => ({
    question_id: q.id,
    selected_option_ids: choices[q.id] || [],
    text: free[q.id]?.trim() || undefined,
  }))
  const complete = answers.every((a) => a.text || a.selected_option_ids.length)
  function submit() {
    if (input.kind !== 'clarification' || !complete) return
    const labels = input.questions
      .flatMap((q) => [
        ...q.options.filter((o) => choices[q.id]?.includes(o.id)).map((o) => o.label),
        free[q.id]?.trim(),
      ])
      .filter(Boolean)
    answer({ kind: 'answers', answers }, labels.join(' · '))
  }
  return (
    <div className="ask">
      <strong>{input.prompt}</strong>
      {input.questions.map((q) => (
        <fieldset key={q.id}>
          <legend>{q.text}</legend>
          {q.options.map((opt) => (
            <label key={opt.id}>
              <input
                type={q.multiple ? 'checkbox' : 'radio'}
                name={q.id}
                checked={choices[q.id]?.includes(opt.id) ?? false}
                onChange={(e) => {
                  let ids = choices[q.id] || []
                  ids = q.multiple
                    ? e.target.checked
                      ? [...ids, opt.id]
                      : ids.filter((id) => id !== opt.id)
                    : [opt.id]
                  choose({ ...choices, [q.id]: ids })
                }}
              />
              <span>
                {opt.label}
                {opt.description && <small>{opt.description}</small>}
              </span>
            </label>
          ))}
          {q.allow_text && (
            <input
              aria-label={'Answer: ' + q.text}
              maxLength={2000}
              placeholder="Your answer…"
              value={free[q.id] || ''}
              onChange={(e) => type({ ...free, [q.id]: e.target.value })}
            />
          )}
        </fieldset>
      ))}
      <button className="primary" disabled={!complete} onClick={submit}>
        Continue
      </button>
    </div>
  )
}

export function Asset({ asset, large = false }: { asset: Media; large?: boolean }) {
  const [broken, fail] = useState(false)
  if (broken)
    return (
      <p className="error">
        Preview unavailable. The link may have expired.{' '}
        <a href={mediaPath(asset.url)} target="_blank" rel="noreferrer">
          Open original
        </a>
      </p>
    )
  if (asset.kind === 'audio')
    return (
      <audio controls src={mediaPath(asset.url)} preload="metadata" onError={() => fail(true)} />
    )
  if (asset.kind === '3d') return <Preview3D url={mediaPath(asset.url)} />
  return asset.kind === 'video' ? (
    <video
      src={mediaPath(asset.url)}
      controls
      playsInline
      preload="metadata"
      onError={() => fail(true)}
    />
  ) : (
    <img
      src={mediaPath(asset.url)}
      onError={() => fail(true)}
      alt={large ? 'Full image' : 'Image result'}
    />
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, mark] = useState(false)
  return (
    <button
      title="Copy prompt"
      aria-label="Copy prompt"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          mark(true)
          setTimeout(() => mark(false), 1600)
        } catch {
          window.prompt('Copy this prompt', text)
        }
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  )
}

type Props = {
  turn: Turn
  id: string
  last: boolean
  studio: Studio
  preview: (m: Media) => void
  edit: (d: Seed) => void
  fork: (d: Seed) => void
  locked: boolean
}
export function Exchange({ turn: t, id, last, studio, preview, edit, fork, locked }: Props) {
  const r = t.result
  const b = t.brief
  const waiting = !t.problem && (!r || !!t.unsent || !r.stopped)
  const question = r?.pending[0]
  return (
    <article>
      <div className="user">
        <div>
          {b.reference && (
            <small>
              {b.reference.name}
              {studio.demo ? ' · Preview only' : ''}
            </small>
          )}
          {b.prompt}
        </div>
        <footer>
          {[
            b.mode !== 'Auto' && b.mode,
            b.ratio !== 'Auto' && b.ratio,
            b.endpoint,
            b.resolution,
            b.duration && b.duration + 's',
          ]
            .filter(Boolean)
            .join(' · ')}
          <CopyButton text={b.prompt} />
        </footer>
      </div>
      <div className="response">
        <div className="byline">
          <img src="./mark.svg" alt="" />
          Forma {studio.demo && <small>Demo</small>}
        </div>
        {t.answers.map((a, i) => (
          <div key={i} className="answered">
            <Check size={15} />
            {a}
          </div>
        ))}
        {r?.text && <div className="reply">{r.text}</div>}
        {r?.media.map((m, index) => (
          <div className="result" id={t.key + '-' + index} key={m.url}>
            <div className="media">
              <Asset asset={m} />
              {m.kind === 'image' && (
                <button className="expand" aria-label="Expand image" onClick={() => preview(m)}>
                  <Maximize2 size={16} />
                </button>
              )}
            </div>
            <div className="actions">
              {(m.kind === 'image' || m.kind === 'video') && (
                <button
                  disabled={locked}
                  onClick={() =>
                    edit({
                      mode: 'Auto',
                      ratio: b.ratio,
                      prompt: '',
                      reference: { ...m, name: 'Previous ' + m.kind },
                    })
                  }
                >
                  <ScanLine />
                  Use as reference
                </button>
              )}
              {m.kind === 'image' && (
                <button
                  disabled={locked}
                  onClick={() =>
                    edit({
                      mode: 'Video',
                      ratio: b.ratio,
                      duration: 5,
                      prompt:
                        'Animate this still with a slow camera push. Keep the subject and lighting consistent.',
                      reference: { ...m, name: 'Starting frame' },
                    })
                  }
                >
                  <Clapperboard />
                  Animate
                </button>
              )}
              <a
                target="_blank"
                rel="noreferrer"
                href={mediaPath(m.url)}
                download={studio.demo ? 'forma-sample.' + m.url.split('.').at(-1) : undefined}
              >
                {studio.demo ? <Download /> : <ArrowUpRight />}
                {studio.demo ? 'Download sample' : 'Open original'}
              </a>
            </div>
          </div>
        ))}
        {waiting && (
          <div className="status" role="status">
            <i />
            {t.unsent?.action === 'cancel'
              ? 'Stopping…'
              : t.unsent?.action === 'answer'
                ? 'Sending answer…'
                : r?.activity || 'Sending your brief…'}
            {r?.progress && !t.unsent && (
              <progress
                aria-label="Generation progress"
                max={r.progress.total}
                value={r.progress.completed}
              />
            )}
          </div>
        )}
        {r?.status === 'cancelled' && <p>Task stopped.</p>}
        {r?.status === 'completed' && !r.text && !r.media.length && !r.error && (
          <p>No preview was returned. Try a more specific request.</p>
        )}
        {!studio.demo &&
          r?.cost &&
          (r.cost.settled != null ? (
            <p className="charge">Settled for this response · {dollars(r.cost.settled)}</p>
          ) : (
            r.cost.estimated != null && (
              <p className="charge">Estimated for this response · {dollars(r.cost.estimated)}</p>
            )
          ))}
        {!studio.demo && last && r?.stopped && (
          <CostSummary key={r.id} conversation={r.conversation} />
        )}
        {question && !t.unsent && !t.problem && (
          <InputForm
            key={question.id}
            input={question}
            answer={(a, label) => studio.answer(id, question.id, a, label)}
          />
        )}
        {(t.problem || r?.error) && (
          <div role="alert" className="error">
            {t.problem || r?.error}
          </div>
        )}
        {last && (
          <div className="actions">
            {t.problem && (
              <button onClick={() => studio.retry(id)}>
                <RotateCw />
                Retry safely
              </button>
            )}
            {t.problem && !r && <button onClick={() => fork(b)}>Edit in new chat</button>}
            {t.problem && r && !r.retryAnswer && (
              <button onClick={() => studio.refresh(id)}>Check status</button>
            )}
            {r && (!r.stopped || question) && (!t.unsent || t.problem) && (
              <button onClick={() => studio.cancel(id)}>
                <Square />
                Stop task
              </button>
            )}
            {(t.problem || r?.error || r?.status === 'cancelled') && !locked && (
              <button onClick={() => edit(b)}>Edit prompt</button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
