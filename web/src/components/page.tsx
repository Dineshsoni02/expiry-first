import type { ReactNode } from 'react';

interface Props {
  title: string;
  /** A line under the title. */
  about?: ReactNode;
  /** Buttons beside the title. */
  actions?: ReactNode;
  children: ReactNode;
}

export function Page({ title, about, actions, children }: Props) {
  return (
    <>
      <title>{`${title} · Expiry First`}</title>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          {about !== undefined && <p className="soft">{about}</p>}
        </div>
        {actions !== undefined && <div>{actions}</div>}
      </div>
      <div className="stack">{children}</div>
    </>
  );
}
