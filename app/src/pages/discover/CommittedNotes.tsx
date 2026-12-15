/**
 * Every reason a committed cell is a dash or a run is withheld, printed in full.
 *
 * ## Why this is its own module
 *
 * It is the honesty half of the committed band, and it is a list rather than a table cell: the
 * sentence behind a dash does not fit in its column, and a `title` is a second place to read a
 * reason rather than the first. Keeping it apart from the table means the band's own file stays
 * the markup of seven columns, and a change to how a reason is worded cannot touch a column.
 *
 * ## Why the rule id keeps its own `<code>`
 *
 * The same reason `RuleLine` gives: the id is the handle a reader copies into a bug report or
 * matches against the rule table, so it stays monospace while the prose loses the parenthetical
 * that repeated it. The prose keeps its terminal period.
 */
import type { RowNote } from "./committed-rows.js";

/** The heading over the list, exported so the markup and the tests agree on it. */
export const NOTES_TITLE = "What these rows cannot say";

export function NoteList({ notes }: { readonly notes: readonly RowNote[] }) {
  return (
    <div className="committed-notes">
      <h3 className="committed-notes__title">{NOTES_TITLE}</h3>
      <ul className="committed-notes__list">
        {notes.map((note) => (
          <li key={note.key} className="committed-notes__item">
            <span className="committed-notes__label">{note.label}</span>
            <span className="committed-notes__names">{note.names.join(", ")}</span>
            <span className="committed-notes__text">
              {note.text}
              {note.rule === null ? null : (
                <>
                  {" "}
                  Rule <code>{note.rule}</code>.
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
