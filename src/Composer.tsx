import { ModelPicker } from './Tools'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Bookmark,
  Box,
  AudioLines,
  Check,
  ChevronDown,
  Clapperboard,
  Image as Picture,
  Link2,
  Paperclip,
  Plus,
  Proportions,
  Sparkles,
  SlidersHorizontal,
  Upload,
  X,
  LoaderCircle,
} from 'lucide-react'
import {
  formats,
  taskFor,
  mediaPath,
  limit,
  modes,
  ratios,
  resolutions,
  durations,
  type AgentModel,
  validLink,
  type Brief,
  type Kind,
  type Reference,
} from '../shared/types'
import { empty, type Draft } from './ideas'
import { post } from './studio'

export type Seed = Draft & { reference?: Reference }
type Props = {
  demo: boolean
  saveSkill: (name: string, d: Draft) => boolean
  models: AgentModel[]
  unavailable: boolean
  onSend: (b: Brief) => void
  seed?: Seed
  disabled: boolean
  thread: boolean
}
export function Composer({
  demo,
  onSend,
  seed,
  disabled,
  thread,
  models,
  unavailable,
  saveSkill,
}: Props) {
  const [draft, set] = useState<Seed>(seed || empty)
  const [skillName, rename] = useState('')
  const [menu, open] = useState<'save' | 'add' | 'mode' | 'ratio' | 'link' | 'settings' | null>(
    null,
  )
  const [url, setUrl] = useState('')
  const [kind, setKind] = useState<Kind>('image')
  const [file, pick] = useState<File>()
  const [error, show] = useState('')
  const [busy, uploading] = useState(false)
  const [drag, dragging] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const { prompt, mode, ratio, reference } = draft
  const details = [
    draft.resolution,
    draft.endpoint?.split('/').at(-1),
    draft.duration && draft.duration + 's',
    models.find((m) => m.id === draft.model)?.label,
  ]
    .filter(Boolean)
    .join(' · ')
  const [localPreview, setLocalPreview] = useState<string>()
  useEffect(() => {
    if (!file) return setLocalPreview(undefined)
    const src = URL.createObjectURL(file)
    setLocalPreview(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  const preview = localPreview || (reference?.artifact ? mediaPath(reference.url) : undefined)
  const visual = mode !== 'Audio' && mode !== '3D'
  const task = taskFor(mode, file?.type.startsWith('image/') || reference?.kind === 'image')
  const ModeIcon =
    mode === '3D'
      ? Box
      : mode === 'Audio'
        ? AudioLines
        : mode === 'Auto'
          ? Sparkles
          : mode === 'Video'
            ? Clapperboard
            : Picture
  const locked = disabled || busy
  useEffect(() => {
    if (seed) {
      set(seed)
      pick(undefined)
      show('')
      area.current?.focus()
    }
  }, [seed])
  useEffect(() => {
    const el = area.current!
    el.style.height = '0px'
    el.style.height = Math.min(180, el.scrollHeight) + 'px'
  }, [prompt, disabled])
  useEffect(() => {
    function close(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) open(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  function attach(f?: File) {
    open(null)
    if (!f || locked) return
    if (!formats.some((m) => m === f.type) || !f.size || f.size > limit) {
      show('Choose a JPEG, PNG, WebP, MP4 or WebM up to 20 MB.')
      return
    }
    set({ ...draft, endpoint: undefined, reference: undefined })
    pick(f)
    show('')
    area.current?.focus()
  }
  function addURL() {
    if (!validLink(url) || url.length > 8192) {
      show('Enter a public HTTPS link to an image or video.')
      return
    }
    set({ ...draft, endpoint: undefined, reference: { url, kind, name: new URL(url).hostname } })
    pick(undefined)
    open(null)
    show('')
    setUrl('')
    area.current?.focus()
  }
  async function submit() {
    if (!prompt.trim() || locked || unavailable) return
    uploading(true)
    show('')
    open(null)
    try {
      let ref = reference
      if (file) {
        // A demo attachment stays local. Only its name is shown with the turn.
        const src = demo
          ? 'https://demo.invalid/sample'
          : (await post<{ url: string }>('upload', false, file)).url
        ref = {
          url: src,
          name: file.name,
          kind: file.type.startsWith('video/') ? 'video' : 'image',
        }
      }
      onSend({ ...draft, prompt: prompt.trim(), reference: ref })
      set(empty)
      pick(undefined)
    } catch (e) {
      show(e instanceof Error ? e.message : 'Upload failed. Please try again.')
    } finally {
      uploading(false)
    }
  }
  return (
    <div className="composer-wrap">
      <div
        className={'composer ' + (drag ? 'drag ' : '') + (locked ? 'locked' : '')}
        ref={box}
        onDragOver={(e) => {
          e.preventDefault()
          if (!locked) dragging(true)
        }}
        onDragLeave={() => dragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          dragging(false)
          attach(e.dataTransfer.files[0])
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') open(null)
        }}
      >
        {(file || reference) && (
          <div className="file">
            {preview ? (
              file?.type.startsWith('video/') || reference?.kind === 'video' ? (
                <video muted preload="metadata" src={preview} />
              ) : (
                <img src={preview} alt="" />
              )
            ) : (
              <Paperclip size={15} />
            )}
            <span>{file?.name || reference?.name}</span>
            {demo && <small>Preview only</small>}
            <button
              aria-label="Remove reference"
              disabled={busy}
              onClick={() => {
                pick(undefined)
                set({ ...draft, endpoint: undefined, reference: undefined })
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {prompt.trim() && !locked && (
          <button
            className="save-skill"
            title="Save skill"
            aria-label="Save skill"
            onClick={() => {
              rename(prompt.trim().slice(0, 38))
              open(menu === 'save' ? null : 'save')
            }}
          >
            <Bookmark size={17} />
          </button>
        )}
        <textarea
          ref={area}
          rows={1}
          maxLength={6000}
          aria-label="Creative prompt"
          placeholder={
            busy
              ? 'Preparing your request…'
              : disabled
                ? 'Waiting for the current task…'
                : thread
                  ? 'Describe a change or a new idea…'
                  : 'Describe what you want to create…'
          }
          value={prompt}
          disabled={locked}
          onFocus={() => open(null)}
          onChange={(e) => set({ ...draft, prompt: e.target.value })}
          onPaste={(e) => {
            if (e.clipboardData.files[0]) {
              e.preventDefault()
              attach(e.clipboardData.files[0])
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
        />
        <div className="controls">
          <input
            type="file"
            hidden
            accept={formats.join(',')}
            ref={picker}
            onChange={(e) => {
              attach(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            className="add"
            aria-label="Add reference"
            title="Add a file or link"
            disabled={locked}
            onClick={() => {
              show('')
              open(menu === 'add' ? null : 'add')
            }}
          >
            <Plus size={20} />
          </button>
          <button
            className="choice"
            aria-label={'Output type: ' + mode}
            disabled={locked}
            onClick={() => open(menu === 'mode' ? null : 'mode')}
          >
            <ModeIcon size={16} />
            {mode}
            <ChevronDown size={14} />
          </button>
          {visual && (
            <button
              className="choice ratio"
              aria-label={'Aspect ratio: ' + ratio}
              disabled={locked}
              onClick={() => open(menu === 'ratio' ? null : 'ratio')}
            >
              <Proportions size={17} />
              {ratio === 'Auto' ? 'Ratio' : ratio}
              <ChevronDown size={14} />
            </button>
          )}
          <button
            className={'choice settings-toggle' + (details ? ' configured' : '')}
            aria-label="Prompt settings"
            aria-expanded={menu === 'settings'}
            title={details || 'Prompt settings'}
            disabled={locked}
            onClick={() => open(menu === 'settings' ? null : 'settings')}
          >
            <SlidersHorizontal size={16} />
            <span>{details || 'Settings'}</span>
          </button>
          <button
            className="send"
            aria-label="Send prompt"
            title="Send prompt (Enter)"
            disabled={locked || unavailable || !prompt.trim()}
            onClick={submit}
          >
            {busy ? <LoaderCircle className="spin" /> : <ArrowUp size={22} strokeWidth={2.3} />}
          </button>
        </div>
        {menu && (
          <div className={'popover ' + menu}>
            {menu === 'add' && (
              <>
                <button onClick={() => picker.current?.click()}>
                  <Upload />
                  Upload photo or video
                </button>
                <button
                  onClick={() => {
                    show('')
                    open('link')
                  }}
                >
                  <Link2 />
                  Add a URL
                </button>
                <small>
                  {demo ? 'Demo files stay on this device.' : 'Sent to fal when you submit.'} Up to
                  20 MB.
                </small>
              </>
            )}
            {menu === 'mode' &&
              modes.map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    set({
                      ...draft,
                      mode: m,
                      endpoint: undefined,
                      resolution: m === '3D' || m === 'Audio' ? undefined : draft.resolution,
                      ratio: m === '3D' || m === 'Audio' ? 'Auto' : draft.ratio,
                      duration: m === 'Video' ? draft.duration : undefined,
                    })
                    open(null)
                  }}
                >
                  {m === 'Auto'
                    ? 'Auto · let the agent pick'
                    : m === 'Audio'
                      ? 'Audio · sound effects'
                      : m === '3D'
                        ? '3D · GLB model'
                        : m}
                  {m === mode && <Check />}
                </button>
              ))}
            {menu === 'ratio' &&
              ratios.map((v) => (
                <button
                  key={v}
                  onClick={() => {
                    set({ ...draft, ratio: v })
                    open(null)
                  }}
                >
                  {v}
                  {v === ratio && <Check />}
                </button>
              ))}
            {menu === 'save' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (saveSkill(skillName, draft)) {
                    open(null)
                    show('')
                  } else show('Could not save skill. Check your storage.')
                }}
              >
                <strong>Save as a skill</strong>
                <input
                  aria-label="Skill name"
                  autoFocus
                  required
                  maxLength={56}
                  value={skillName}
                  onChange={(e) => rename(e.target.value)}
                />
                <small>Saves this prompt and settings without attachments.</small>
                <button className="primary" disabled={!skillName.trim()}>
                  Save to skills
                </button>
              </form>
            )}
            {menu === 'settings' && (
              <>
                <strong>Prompt settings</strong>
                {visual && (
                  <label>
                    Resolution
                    <select
                      value={draft.resolution || ''}
                      onChange={(e) =>
                        set({ ...draft, resolution: resolutions.find((v) => v === e.target.value) })
                      }
                    >
                      <option value="">Auto</option>
                      {resolutions.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                )}
                {mode === 'Video' && (
                  <label>
                    Duration
                    <select
                      value={draft.duration || ''}
                      onChange={(e) =>
                        set({
                          ...draft,
                          duration: durations.find((v) => v === Number(e.target.value)),
                        })
                      }
                    >
                      <option value="">Auto</option>
                      {durations.map((s) => (
                        <option key={s} value={s}>
                          {s} seconds
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <ModelPicker
                  demo={demo}
                  task={task}
                  endpoint={draft.endpoint}
                  choose={(endpoint) => set({ ...draft, endpoint })}
                />
                {!demo && (
                  <label>
                    Reasoning model
                    <select
                      value={draft.model || ''}
                      onChange={(e) => set({ ...draft, model: e.target.value || undefined })}
                    >
                      <option value="">Account default</option>
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <small>
                  {demo
                    ? 'Settings apply to live requests only.'
                    : 'Preferences apply to this prompt only. Model support varies.'}
                </small>
                <button className="primary" onClick={() => open(null)}>
                  Done
                </button>
              </>
            )}
            {menu === 'link' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addURL()
                }}
              >
                <strong>Reference link</strong>
                <input
                  aria-label="Media URL"
                  autoFocus
                  placeholder="https://…"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value)
                    setKind(/\.(mp4|webm|mov)(\?|$)/i.test(e.target.value) ? 'video' : 'image')
                  }}
                />
                <div>
                  <select
                    aria-label="Reference type"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as Kind)}
                  >
                    <option value="image">Image</option>
                    <option value="video">Video</option>
                  </select>
                  <button type="submit" className="primary">
                    Attach
                  </button>
                </div>
                {error && <small role="alert">{error}</small>}
              </form>
            )}
          </div>
        )}
      </div>
      {error && menu !== 'link' && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
