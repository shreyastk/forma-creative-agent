import { useState } from 'react'
import { Columns2, SplitSquareHorizontal } from 'lucide-react'
import type { Media } from '../shared/types'
import { Asset } from './Thread'

type Version = { media: Media; prompt: string; anchor: string }

export function Compare({ images }: { images: Version[] }) {
  const [split, toggle] = useState(false)
  const [position, move] = useState(50)
  const [pair, select] = useState([1, 0])
  const [a, b] = pair.map((i) => images[i])
  return (
    <div className="compare">
      <div className="comparison-modes">
        <button aria-pressed={!split} onClick={() => toggle(false)}>
          <Columns2 size={16} />
          Side by side
        </button>
        <button aria-pressed={split} onClick={() => toggle(true)}>
          <SplitSquareHorizontal size={16} />
          Slider
        </button>
      </div>
      <div className={split ? 'wipe' : 'pair'}>
        <div>
          <Asset key={a.anchor} asset={a.media} large />
        </div>
        <div style={split ? { clipPath: 'inset(0 0 0 ' + position + '%)' } : undefined}>
          <Asset key={b.anchor} asset={b.media} large />
        </div>
        {split && (
          <>
            <span style={{ left: position + '%' }} aria-hidden="true">
              ↔
            </span>
            <input
              type="range"
              aria-label="Image split position"
              min={0}
              max={100}
              value={position}
              onChange={(e) => move(Number(e.target.value))}
            />
          </>
        )}
      </div>
      <div className="comparison-select">
        {pair.map((chosen, side) => (
          <div key={side}>
            <label>
              {side ? 'B' : 'A'}
              <select
                aria-label={side ? 'Right image' : 'Left image'}
                value={chosen}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  select(pair.map((v, i) => (i === side ? next : v === next ? chosen : v)))
                }}
              >
                {images.map((v, i) => (
                  <option key={v.anchor} value={i}>
                    Draft {images.length - i} · {v.prompt.slice(0, 50)}
                  </option>
                ))}
              </select>
            </label>
            <p>{images[chosen].prompt}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
