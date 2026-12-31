import { createElement, useEffect, useState } from 'react'
import { Bookmark, Box, AudioLines, Play, Trash2, PencilLine } from 'lucide-react'
import type { CatalogItem, Task } from '../shared/types'
import type { Draft } from './ideas'
import type { Cache } from './Account'
import { post } from './studio'

export function ModelPicker({
  task,
  endpoint,
  choose,
  demo,
}: {
  task?: Task
  endpoint?: string
  choose: (s?: string) => void
  demo: boolean
}) {
  const [items, list] = useState<CatalogItem[]>([])
  const [filter, search] = useState('')
  const [note, message] = useState('')
  useEffect(() => {
    if (!task || demo) return
    let active = true
    list([])
    message('Checking available models…')
    const timer = setTimeout(
      () =>
        post<CatalogItem[]>('models', false, { category: task, keywords: filter.trim() })
          .then((data) => {
            if (!active) return
            list(data)
            message(data.length ? '' : 'No matching models. Auto is still available.')
          })
          .catch(() => {
            if (active) {
              list([])
              message('Catalog unavailable. Use Auto or check fal access.')
            }
          }),
      250,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [filter, task, demo])
  if (!task)
    return <small>Choose a specific output without an edit reference to pick a model.</small>
  if (demo)
    return (
      <small>
        Demo uses a bundled{' '}
        {task === 'sound-effects'
          ? 'sound'
          : task === 'image-to-3d'
            ? 'model'
            : task.includes('video')
              ? 'clip'
              : 'image'}
        . The local app lists generation models after connecting to fal.
      </small>
    )
  return (
    <>
      <label>
        Find a model
        <input
          value={filter}
          placeholder="Search catalog"
          maxLength={70}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <label>
        Generation model
        <select value={endpoint || ''} onChange={(e) => choose(e.target.value || undefined)}>
          <option value="">Auto</option>
          {endpoint && !items.some((m) => m.id === endpoint) && (
            <option value={endpoint}>{endpoint}</option>
          )}
          {items.map((m) => (
            <option value={m.id} key={m.id}>
              {m.title}
            </option>
          ))}
        </select>
      </label>
      {note && <small role="status">{note}</small>}
    </>
  )
}

type Skill = { id: string; name: string; draft: Draft }
export function useSkills(cache: Cache | undefined, demo: boolean) {
  const key = 'forma:skills:' + (demo ? 'demo' : 'live')
  const [skills, set] = useState<Skill[]>(() => {
    try {
      const saved = JSON.parse((cache ?? localStorage).getItem(key) || '[]')
      return Array.isArray(saved) ? saved : []
    } catch {
      return []
    }
  })
  const [error, fail] = useState('')
  function change(next: Skill[]) {
    try {
      ;(cache ?? localStorage).setItem(key, JSON.stringify(next))
      set(next)
      fail('')
      return true
    } catch {
      fail('Storage unavailable. The changes were not saved.')
      return false
    }
  }
  function save(name: string, d: Draft) {
    const { prompt, mode, ratio, resolution, duration, model, endpoint } = d
    const draft = { prompt: prompt.trim(), mode, ratio, resolution, duration, model, endpoint }
    if (!name.trim() || !draft.prompt) return false
    return change([{ id: crypto.randomUUID(), name: name.trim(), draft }, ...skills])
  }
  return { skills, error, save, remove: (id: string) => change(skills.filter((s) => s.id !== id)) }
}
export function Skills({
  tools,
  demo,
  choose,
  locked,
}: {
  tools: ReturnType<typeof useSkills>
  demo: boolean
  choose: (d: Draft, send: boolean) => void
  locked: boolean
}) {
  const [confirm, set] = useState('')
  return (
    <div className="skills">
      <p>
        Save prompts and settings from the composer. Files and references stay in the original chat.
      </p>
      {tools.error && <p role="alert">{tools.error}</p>}
      {tools.skills.length === 0 && (
        <div className="empty-skills">
          <Bookmark />
          <b>No skills yet</b>
          <p>Write a prompt and select the bookmark to save it.</p>
        </div>
      )}
      {tools.skills.map(({ id, name, draft: d }) => (
        <div className="recipe" key={id}>
          <strong>{name}</strong>
          <small>
            {[d.mode, d.ratio !== 'Auto' && d.ratio, d.resolution, d.duration && d.duration + 's']
              .filter(Boolean)
              .join(' · ')}
          </small>
          <p>{d.prompt}</p>
          <div className="actions">
            {confirm === id ? (
              <>
                <button onClick={() => set('')}>Keep</button>
                <button onClick={() => tools.remove(id)}>Remove skill</button>
              </>
            ) : (
              <>
                <button disabled={locked} className="primary" onClick={() => choose(d, true)}>
                  <Play />
                  {demo ? 'Run sample' : 'Run with fal · paid'}
                </button>
                <button disabled={locked} onClick={() => choose(d, false)}>
                  <PencilLine />
                  Edit prompt
                </button>
                <button aria-label={'Remove ' + name} onClick={() => set(id)}>
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
export function Preview3D({ url }: { url: string }) {
  const [ready, load] = useState(false)
  const [failed, fail] = useState(false)
  const [element, setElement] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!element) return
    const onError = () => fail(true)
    element.addEventListener('error', onError)
    return () => element.removeEventListener('error', onError)
  }, [element])
  useEffect(() => {
    import('@google/model-viewer').then(() => load(true)).catch(() => fail(true))
  }, [])
  if (failed) return <p className="error">3D preview unavailable. Open or download the original.</p>
  return ready ? (
    createElement('model-viewer', {
      ref: setElement,
      src: url,
      alt: 'Interactive 3D result',
      'camera-controls': '',
      'auto-rotate': '',
      'shadow-intensity': '1',
      'interaction-prompt': 'none',
      'touch-action': 'pan-y',
      onError: () => fail(true),
    })
  ) : (
    <p role="status">Preparing 3D preview…</p>
  )
}
export function MediaGlyph({ audio }: { audio: boolean }) {
  return (
    <div className="media-glyph">
      {audio ? <AudioLines /> : <Box />}
      {audio ? 'Sound effect' : '3D model'}
    </div>
  )
}
