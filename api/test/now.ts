import { type Moment, momentAt } from '../src/calendar.ts';

export const TIME_ZONE = 'Asia/Kolkata';

/** The moment at which the tests take place. */
export const NOW: Moment = momentAt(new Date('2026-12-26T11:00:00+05:30'), TIME_ZONE);
