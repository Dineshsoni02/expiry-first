import { count, formatDay } from '../format.ts';
import type { ReturnWindow } from '../shared.ts';

const SOON_DAYS = 14;

/** When a batch can go back to its supplier. */
export function ReturnWindowText({ of: { state, opensOn, closesOn, daysLeft } }: { of: ReturnWindow }) {
  switch (state) {
    case 'not_open':
      return `Can go back from ${formatDay(opensOn)}`;
    case 'closed':
      return `Could go back until ${formatDay(closesOn)}`;
    case 'open':
      return (
        <span className={daysLeft <= SOON_DAYS ? 'alert-text' : undefined}>
          Can go back until {formatDay(closesOn)},{' '}
          {daysLeft === 0 ? 'the last day' : `${count(daysLeft, 'day')} left`}
        </span>
      );
  }
}
