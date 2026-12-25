import { useSnap } from '../data/store'
import { useNet } from '../transfer/status'

export function TransferBar() {
  const { links } = useNet()
  const { outbox } = useSnap()
  const rows = Object.entries(links).flatMap(([id, l]) => [
    ...(l.sending
      ? [
          {
            key: `${id}s`,
            p: l.sending,
            text: `Sending ${l.sending.name || 'note'}`,
            left: outbox.filter((o) => o.deviceId === id).length,
          },
        ]
      : []),
    ...(l.receiving
      ? [{ key: `${id}r`, p: l.receiving, text: `Receiving ${l.receiving.name}`, left: 0 }]
      : []),
  ])
  return (
    <>
      {rows.map(({ key, p, text, left }) => (
        <div className="transfer" key={key}>
          <span>{text}</span>
          <small>
            {p.total ? `${Math.floor((p.done / p.total) * 100)}%` : ''}
            {left > 1 ? ` · ${left} left` : ''}
          </small>
          <progress max={p.total || 1} value={p.done} />
        </div>
      ))}
    </>
  )
}
