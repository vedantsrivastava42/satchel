import { type Choice, type Match } from '../../data/matches'
import { pathOf } from '../../data/store'
import { plural } from '../../lib/format'

export function AlreadyHere({
  match: m,
  choice,
  onChange,
}: {
  match: Match
  choice: Choice
  onChange: (c: Choice) => void
}) {
  const total = m.same + m.added + m.changed
  const where = pathOf(m.folder.parentId)
    .map((p) => p.name)
    .join(' / ')
  const options: [Choice, string, string][] = [
    [
      'merge',
      "Add only what's new",
      m.added + m.changed
        ? `${plural(m.added + m.changed, 'file')} added to the folder you have.${m.changed ? ` ${plural(m.changed, 'changed file')} kept beside the old version.` : ''}`
        : 'Everything is already there, so nothing is copied.',
    ],
    [
      'replace',
      'Replace the old one',
      `Ends up with exactly these files.${m.extra ? ` ${plural(m.extra, 'file')} not in this folder will be deleted.` : ''} Identical ones aren't copied again.`,
    ],
    ['both', 'Keep both', 'Adds this as a separate folder.'],
  ]
  return (
    <fieldset className="already">
      <legend>
        {m.same === total
          ? 'You already have this folder'
          : m.same
            ? 'You already have part of this folder'
            : 'There is already a folder with this name'}
        <small>
          “{m.folder.name}”{where && ` in ${where}`} has{' '}
          {m.same === total
            ? total === 1
              ? 'the same file'
              : `the same ${total} files`
            : `${m.same} of these ${plural(total, 'file')}`}
          .
        </small>
      </legend>
      {options.map(([value, label, about]) => (
        <label key={value} className="option">
          <input
            type="radio"
            name={`dup-${m.name}`}
            checked={choice === value}
            onChange={() => onChange(value)}
          />
          <span>
            <b>{label}</b>
            {about}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
