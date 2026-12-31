import { Account, accountStatus, showcase, workspace, type Cache, type Owner } from './Account'
import { MediaGlyph, useSkills, Skills } from './Tools'
import { mediaPath } from '../shared/types'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Columns2,
  Command,
  Images,
  Menu,
  MessageSquare,
  PanelLeft,
  Plus,
  PlugZap,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react'
import { active, createStudio, type Studio } from './studio'
import { Composer, type Seed } from './Composer'
import { ConnectionPanel, useConnection } from './Connection'
import { Compare } from './Compare'
import { Asset, Exchange } from './Thread'
import { empty, ideas } from './ideas'
import type { Media } from '../shared/types'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './studio.css'

function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
function StudioApp({ studio, owner, cache }: { studio: Studio; owner: Owner; cache?: Cache }) {
  const { demo } = studio
  const state = useConnection(demo)
  const tools = useSkills(cache, demo)
  const [saveProblem, warn] = useState(false)
  useEffect(() => {
    const failed = () => warn(true)
    window.addEventListener('forma:save-error', failed)
    return () => window.removeEventListener('forma:save-error', failed)
  }, [])
  const { connection, checking, problem } = state
  const unavailable = !demo && (!connection || checking)
  const { chats, volatile } = useSyncExternalStore(studio.subscribe, studio.snapshot)
  const [id, select] = useState(() => location.hash.slice(1))
  const [collapsed, collapse] = useState(false)
  const [mobile, drawer] = useState(false)
  const [panel, open] = useState<
    | 'skills'
    | 'account'
    | 'help'
    | 'search'
    | 'library'
    | 'remove'
    | 'connection'
    | 'compare'
    | Media
  >()
  const [query, filter] = useState('')
  const [seed, fill] = useState<Seed>()
  const [generation, reset] = useState(0)
  const chat = chats.find((c) => c.id === id)
  const last = chat?.turns.at(-1)
  const locked = active(last)
  const scroll = useRef<HTMLDivElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const stay = useRef(true)
  const library = chats.flatMap((c) =>
    [...c.turns].reverse().flatMap((t) =>
      (t.result?.media || []).map((m, index) => ({
        media: m,
        chat: c,
        prompt: t.brief.prompt,
        anchor: t.key + '-' + index,
      })),
    ),
  )
  const images = library.filter((item) => item.media.kind === 'image')
  function navigate(next = '') {
    if (location.hash.slice(1) !== next)
      history.pushState(null, '', location.pathname + (next ? '#' + next : ''))
    select(next)
    fill(undefined)
    open(undefined)
    drawer(false)
    reset((v) => v + 1)
    stay.current = true
  }
  function show(p: 'skills' | 'account' | 'search' | 'library' | 'help' | 'remove' | 'connection') {
    filter('')
    open(p)
    drawer(false)
  }
  useEffect(() => {
    function back() {
      select(location.hash.slice(1))
      fill(undefined)
      open(undefined)
      stay.current = true
    }
    function hotkey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show('search')
      }
      if (e.key === 'Escape') drawer(false)
    }
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', hotkey)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', hotkey)
    }
  }, [])
  useEffect(() => {
    if (id) studio.resume(id)
  }, [id, studio])
  useEffect(() => {
    if (!chat || !scroll.current) return
    const node = scroll.current
    const observer = new ResizeObserver(() => {
      if (stay.current) node.scrollTop = node.scrollHeight
    })
    if (bottom.current) observer.observe(bottom.current)
    if (stay.current) node.scrollTop = node.scrollHeight
    return () => observer.disconnect()
  }, [chat])
  function startIdea(i: number) {
    fill({ ...empty, mode: 'Image', prompt: ideas[i].prompt })
  }
  const match = chats.filter((c) =>
    c.turns.some((t) => t.brief.prompt.toLowerCase().includes(query.toLowerCase())),
  )
  const composer = (
    <Composer
      key={id + ':' + generation}
      saveSkill={tools.save}
      seed={seed}
      demo={demo}
      models={connection?.models || []}
      unavailable={unavailable}
      disabled={locked}
      thread={!!chat}
      onSend={(b) => {
        const target = chat?.id || crypto.randomUUID()
        stay.current = true
        studio.create(target, b)
        if (!chat) navigate(target)
        else fill(undefined)
      }}
    />
  )
  return (
    <div className={'app ' + (collapsed ? 'collapsed ' : '') + (mobile ? 'drawer' : '')}>
      {mobile && <button className="veil" aria-label="Close menu" onClick={() => drawer(false)} />}
      <aside>
        <header>
          <button className="brand" onClick={() => navigate()}>
            <img alt="" src="./mark.svg" />
            Forma
          </button>
          <button
            className="desktop icon"
            aria-label="Collapse sidebar"
            onClick={() => collapse(true)}
          >
            <PanelLeft />
          </button>
          <button className="mobile icon" aria-label="Close sidebar" onClick={() => drawer(false)}>
            <X />
          </button>
        </header>
        <button className="new" onClick={() => navigate()}>
          <Plus />
          New chat
        </button>
        <nav>
          <button onClick={() => show('search')}>
            <Search />
            Search chats<kbd>Ctrl K</kbd>
          </button>
          <button onClick={() => show('library')}>
            <Images />
            My creations{library.length > 0 && <small>{library.length}</small>}
          </button>
          <button onClick={() => show('skills')}>
            <Bookmark />
            Saved skills{tools.skills.length > 0 && <small>{tools.skills.length}</small>}
          </button>
        </nav>
        <div className="recent">
          <h3>Recent chats</h3>
          {chats.length === 0 ? (
            <p>Your chats will appear here.</p>
          ) : (
            chats.map((c) => (
              <button
                key={c.id}
                className={id === c.id ? 'chosen' : ''}
                onClick={() => navigate(c.id)}
              >
                <MessageSquare />
                <span>{c.title}</span>
                {active(c.turns.at(-1)) && <i />}
              </button>
            ))
          )}
        </div>
        <footer>
          <button onClick={() => show('connection')}>
            <PlugZap />
            {showcase ? 'About this demo' : demo ? 'Connect fal' : 'fal connection'}
            <ChevronRight />
          </button>
          <button onClick={() => show('help')}>
            <CircleHelp />
            Studio guide
            <ChevronRight />
          </button>
          <button className="workspace" onClick={() => show(showcase ? 'help' : 'account')}>
            <div className="avatar">
              <Command />
            </div>
            <div>
              <b>Personal studio</b>
              <small>
                {owner.name
                  ? 'Private workspace'
                  : showcase
                    ? 'Stored in this browser'
                    : 'Local workspace'}
              </small>
            </div>
          </button>
        </footer>
      </aside>
      <main>
        <header className="top">
          {collapsed && (
            <button
              className="desktop icon"
              aria-label="Show sidebar"
              onClick={() => collapse(false)}
            >
              <PanelLeft />
            </button>
          )}
          <button className="mobile icon" aria-label="Open sidebar" onClick={() => drawer(true)}>
            <Menu />
          </button>
          {!chat ? (
            <>
              <span className="mobile brand">
                <img src="./mark.svg" alt="" />
                Forma
              </span>
              <span className="desktop label">Creative studio</span>
            </>
          ) : (
            <>
              <span className="title">{chat.title}</span>
              <button className="icon" aria-label="Remove chat" onClick={() => show('remove')}>
                <Trash2 size={16} />
              </button>
            </>
          )}
          <button
            className={'badge ' + (connection && !checking ? 'live' : '')}
            onClick={() => show('connection')}
          >
            <i />
            {checking
              ? 'Checking fal…'
              : connection
                ? 'fal live'
                : demo
                  ? 'Demo mode'
                  : 'Check access'}
            <ChevronDown size={14} />
          </button>
        </header>
        {!demo && problem && (
          <button className="notice" onClick={() => show('connection')}>
            <PlugZap size={16} /> fal access unverified. Check connection
          </button>
        )}
        {saveProblem && (
          <p className="error">
            Changes could not sync. Check your session and save any drafts before reloading.
          </p>
        )}
        {volatile && (
          <div className="error">
            Browser storage unavailable or full. New changes may be lost on reload.
          </div>
        )}
        {!chat ? (
          <div className="home-scroll">
            <div className="home">
              <div className="intro">
                <h1>
                  What will you <em>create?</em>
                </h1>
                <p>Describe an image or a video, then refine it in the same chat.</p>
              </div>
              {composer}
              <section className="ideas">
                <header>
                  <h2>Start with an idea</h2>
                  <button
                    onClick={() => {
                      const current = ideas.findIndex((v) => v.prompt === seed?.prompt)
                      startIdea(
                        (current +
                          1 +
                          Math.floor(Math.random() * (ideas.length - (current < 0 ? 0 : 1)))) %
                          ideas.length,
                      )
                    }}
                  >
                    <Shuffle size={15} />
                    Surprise me
                  </button>
                </header>
                <div className="grid">
                  {ideas.map((v, i) => (
                    <button
                      className="idea"
                      key={v.id}
                      onClick={() => startIdea(i)}
                      title={v.prompt}
                    >
                      <img src={'./ideas/' + v.id + '.webp'} alt="" />
                      <span>
                        {v.name}
                        <ArrowUpRight size={16} />
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
            <button className="caption" onClick={() => show('connection')}>
              {demo
                ? showcase
                  ? 'Interactive demo · Sample media only'
                  : 'Demo uses sample media. Connect fal for live generation.'
                : 'fal Agent · Live requests may use credits.'}
            </button>
          </div>
        ) : (
          <>
            <div
              className="thread"
              ref={scroll}
              onScroll={(e) => {
                const el = e.currentTarget
                stay.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96
              }}
            >
              <div className="inner" ref={bottom}>
                {chat.turns.map((t) => (
                  <Exchange
                    key={t.key}
                    id={chat.id}
                    studio={studio}
                    last={t === last}
                    turn={t}
                    locked={locked}
                    preview={open}
                    edit={fill}
                    fork={(b) => {
                      navigate()
                      fill({ ...b, reference: b.reference?.artifact ? undefined : b.reference })
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="dock">
              {composer}
              <button className="caption" onClick={() => show('connection')}>
                {demo
                  ? 'Demo mode · Sample media only'
                  : 'fal Agent · Live requests may use credits'}
              </button>
            </div>
          </>
        )}
      </main>
      {panel && (
        <Dialog
          title={
            typeof panel === 'object'
              ? 'Preview'
              : {
                  help: 'Studio guide',
                  connection: showcase ? 'About this demo' : 'fal connection',
                  compare: 'Compare drafts',
                  search: 'Search chats',
                  skills: 'Saved skills',
                  account: owner.name
                    ? 'Studio account'
                    : owner.registered
                      ? 'Sign in'
                      : 'Create account',
                  library: 'My creations',
                  remove: 'Remove this chat?',
                }[panel]
          }
          close={() => open(undefined)}
        >
          {panel === 'account' && !showcase && <Account demo={demo} owner={owner} />}
          {panel === 'skills' && (
            <Skills
              tools={tools}
              demo={demo}
              locked={locked || unavailable}
              choose={(d, send) => {
                open(undefined)
                if (send) {
                  const target = chat?.id || crypto.randomUUID()
                  studio.create(target, d)
                  if (!chat) navigate(target)
                  else {
                    fill(undefined)
                    reset((v) => v + 1)
                  }
                } else fill({ ...d })
              }}
            />
          )}
          {panel === 'connection' &&
            (showcase ? (
              <div className="guide">
                <h3>Sample workspace</h3>
                <p>
                  This public demo uses built-in media. Prompts stay in your browser. Live
                  generation, account creation and uploads require the local server.
                </p>
                <a
                  className="primary source"
                  href="https://github.com/shreyastk/forma-creative-agent"
                  target="_blank"
                  rel="noreferrer"
                >
                  Source and setup <ArrowUpRight size={16} />
                </a>
              </div>
            ) : !owner.name ? (
              <div className="guide">
                <p>
                  Live access requires the local studio owner. Your guest workspace stays separate.
                </p>
                <button className="primary source" onClick={() => open('account')}>
                  {owner.registered ? 'Sign in' : 'Create account'}
                </button>
              </div>
            ) : (
              <ConnectionPanel demo={demo} state={state} />
            ))}
          {panel === 'compare' && images.length > 1 && <Compare images={images} />}
          {panel === 'help' && (
            <div className="guide">
              <h3>{demo ? 'Demo mode' : 'fal Agent'}</h3>
              <p>
                {demo
                  ? 'Explore the workflow for free. Responses use sample images, a clip, a sound effect and a 3D model. Files stay on your device.'
                  : 'Prompts, links and uploaded files are sent to fal. Live requests may use credits. Review generation requests before approving.'}
              </p>
              <h3>Try a first draft</h3>
              <p>
                Pick an idea or describe the subject, setting and lighting. Use + for one reference
                and Auto to choose an image or a video. Press Shift + Enter for a new line.
              </p>
              <h3>Refine a result</h3>
              <p>
                Choose “Use as reference” and describe one change. Open My creations to find a
                previous result. Save originals because media links can expire.
              </p>
              {demo && (
                <>
                  <h3>Enable live generation</h3>
                  <p>
                    Use the local server to verify an AGENT key. Demo and live chats are separate.
                    Never paste keys into chat.
                  </p>
                </>
              )}
              <p className="muted">
                Chats are stored in this browser profile. Use a private device and one tab at a
                time.
              </p>
            </div>
          )}
          {panel === 'search' && (
            <>
              <input
                autoFocus
                aria-label="Search prompts"
                placeholder="Search your prompts…"
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
              <div className="matches">
                {match.map((c) => (
                  <button key={c.id} onClick={() => navigate(c.id)}>
                    <MessageSquare size={16} />
                    <span>{c.title}</span>
                  </button>
                ))}
                {!match.length && (
                  <p>{query ? 'No matching chats.' : 'Start a chat to see it here.'}</p>
                )}
              </div>
            </>
          )}
          {panel === 'library' && (
            <div className="library">
              {images.length > 1 && (
                <button className="primary compare-open" onClick={() => open('compare')}>
                  <Columns2 size={16} />
                  Compare drafts
                </button>
              )}
              {library.map(({ chat: c, media: m, prompt, anchor }) => (
                <button
                  key={anchor}
                  onClick={() => {
                    navigate(c.id)
                    stay.current = false
                    requestAnimationFrame(() =>
                      document.getElementById(anchor)?.scrollIntoView({ block: 'center' }),
                    )
                  }}
                  title={'Open chat: ' + prompt}
                >
                  {m.kind === 'image' ? (
                    <img src={mediaPath(m.url)} alt="" />
                  ) : m.kind === 'video' ? (
                    <video muted src={mediaPath(m.url)} />
                  ) : (
                    <MediaGlyph audio={m.kind === 'audio'} />
                  )}
                  <span>{prompt}</span>
                </button>
              ))}
              {!library.length && <p>Your saved results will appear here.</p>}
            </div>
          )}
          {panel === 'remove' && (
            <>
              <p>
                This removes the chat and media links from{' '}
                {owner.name ? 'your local account' : 'this browser'}. A running fal task may still
                use credits. Stop it first if needed.
              </p>
              <div className="actions">
                <button onClick={() => open(undefined)}>Keep chat</button>
                <button
                  className="primary"
                  onClick={() => {
                    studio.remove(id)
                    navigate()
                  }}
                >
                  Remove locally
                </button>
              </div>
            </>
          )}
          {typeof panel === 'object' && <Asset asset={panel} large />}
        </Dialog>
      )}
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)
async function init() {
  try {
    if (import.meta.env.MODE === 'showcase') {
      const { sample } = await import('./showcase')
      root.render(
        <StudioApp
          owner={{ registered: false }}
          studio={createStudio(true, sample, undefined, 'tour:')}
        />,
      )
      return
    }
    const config = await fetch('/api/config')
    if (!config.ok) throw new Error()
    const { demo } = await config.json()
    const owner = await accountStatus()
    if (!demo && !owner.name) {
      root.render(
        <div className="login">
          <div className="brand">
            <img src="./mark.svg" alt="" />
            Forma
          </div>
          <h1>{owner.registered ? 'Sign in' : 'Create account'}</h1>
          <Account owner={owner} demo={false} />
        </div>,
      )
      return
    }
    const cache = owner.name ? await workspace(demo) : undefined
    root.render(
      <StudioApp owner={owner} cache={cache} studio={createStudio(demo, undefined, cache)} />,
    )
  } catch {
    root.render(
      <section className="offline">
        Couldn’t reach the Forma server.{' '}
        <button className="primary" onClick={init}>
          Reconnect
        </button>
      </section>,
    )
  }
}
void init()
