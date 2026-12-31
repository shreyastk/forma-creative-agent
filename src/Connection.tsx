import { useCallback, useEffect, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDollarSign,
  LoaderCircle,
  PlugZap,
  RefreshCw,
} from 'lucide-react'
import type { Connection, Usage } from '../shared/types'
import { post } from './studio'

export const dollars = (amount: number) =>
  amount > 0 && amount < 0.0001
    ? '<$0.0001'
    : amount.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 4,
      })

export function useConnection(demo: boolean) {
  const [connection, set] = useState<Connection>()
  const [checking, wait] = useState(!demo)
  const [problem, fail] = useState('')
  const check = useCallback(async () => {
    wait(true)
    fail('')
    try {
      const result = await post<Connection>('connection', demo)
      if (demo) {
        // Discard the demo route and create a fresh live store. Never replay a sample prompt.
        history.replaceState(null, '', location.pathname)
        location.reload()
        return
      }
      set(result)
    } catch (e) {
      set(undefined)
      fail(e instanceof Error ? e.message : 'Could not verify fal access.')
    } finally {
      wait(false)
    }
  }, [demo])
  useEffect(() => {
    if (!demo) void check()
  }, [demo, check])
  return { connection, checking, problem, check }
}

export function ConnectionPanel({
  state,
  demo,
}: {
  state: ReturnType<typeof useConnection>
  demo: boolean
}) {
  const { connection, checking, problem, check } = state
  return (
    <div className="connection">
      <div className={'provider ' + (connection ? 'verified' : '')}>
        {connection ? <CheckCircle2 /> : <PlugZap />}
        <div>
          <strong>
            {connection
              ? 'Connected to fal Agent'
              : demo
                ? 'Using sample media'
                : 'Check fal access'}
          </strong>
          <small>
            {connection
              ? connection.models.length +
                ' available agent model' +
                (connection.models.length === 1 ? '' : 's')
              : 'The connection check reads the model list only.'}
          </small>
        </div>
      </div>
      {!connection && (
        <ol>
          <li>
            Create a fal key with <b>AGENT</b> permission.
            <a href="https://fal.ai/dashboard/keys" target="_blank" rel="noreferrer">
              Open fal keys <ArrowUpRight size={15} />
            </a>
          </li>
          <li>
            Save the key as <code>FAL_KEY</code> in <code>.env</code> beside{' '}
            <code>package.json</code>. Keep it out of chat.
          </li>
          <li>
            Check access here.{' '}
            {demo && 'Success opens a fresh live workspace. Your sample chats stay separate.'}
          </li>
        </ol>
      )}
      {connection && (
        <p>
          Pick a reasoning model in prompt settings or use your account default. Images and videos
          use separate generation models.
        </p>
      )}
      <p className="muted">
        Live prompts, uploads and approvals go to fal. Planning and generation can use credits.
      </p>
      {problem && (
        <div className="error" role="alert">
          {problem}
        </div>
      )}
      <button className="primary" disabled={checking} onClick={check}>
        {checking ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />}
        {checking ? 'Checking access…' : demo ? 'Check and connect' : 'Check connection'}
      </button>
    </div>
  )
}

export function CostSummary({ conversation }: { conversation: string }) {
  const [summary, set] = useState<Usage>()
  const [problem, fail] = useState('')
  const [busy, wait] = useState(false)
  async function load() {
    wait(true)
    fail('')
    try {
      set(await post<Usage>('usage', false, { conversation }))
    } catch {
      fail('Couldn’t load costs. Your results are still available.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="costs">
      <button disabled={busy} onClick={load}>
        {busy ? <LoaderCircle size={15} className="spin" /> : <CircleDollarSign size={15} />}
        {busy ? 'Checking costs…' : summary ? 'Refresh chat costs' : 'Check chat costs'}
      </button>
      {summary && (
        <p role="status">
          <b>{dollars(summary.totalUsd)}</b> for {summary.priced} priced generation request
          {summary.priced === 1 ? '' : 's'}. Excludes {summary.unpriced} unpriced and all language
          model requests.
        </p>
      )}
      {problem && <small role="alert">{problem}</small>}
    </div>
  )
}
