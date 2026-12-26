import { Fragment } from 'react'
import { useSnap } from '../../data/store'
import { useNet } from '../../transfer/status'

/** Progress of everything being sent or received. */
export function TransferBar() {
  const { links } = useNet()
  const { outbox } = useSnap()
  return Object.entries(links).map(([deviceId, { sending, receiving }]) => (
    <Fragment key={deviceId}>
      {sending && (
        <Row
          text={`Sending ${sending.name || 'note'}`}
          progress={sending}
          left={outbox.filter((o) => o.deviceId === deviceId).length}
        />
      )}
      {receiving && <Row text={`Receiving ${receiving.name}`} progress={receiving} left={0} />}
    </Fragment>
  ))
}

type RowProps = { text: string; progress: { done: number; total: number }; left: number }

function Row({ text, progress: { done, total }, left }: RowProps) {
  return (
    <div className="transfer">
      <span>{text}</span>
      <small>
        {total ? `${Math.floor((done / total) * 100)}%` : ''}
        {left > 1 ? ` · ${left} left` : ''}
      </small>
      <progress max={total || 1} value={done} />
    </div>
  )
}
