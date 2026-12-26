interface Props {
  /** For example "bill". */
  what: string;
  askAgain: () => void;
}

export function Unanswered({ what, askAgain }: Props) {
  return (
    <div className="notice is-alert" role="alert">
      <h2>No answer from the server</h2>
      <p>
        This {what} may already be saved. Ask again before you do anything else. It will not be saved a second
        time.
      </p>
      <button type="button" className="button button-primary" autoFocus onClick={askAgain}>
        Ask again
      </button>
    </div>
  );
}
