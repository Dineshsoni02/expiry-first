import { type Month, printExpiry } from '../shared.ts';

interface Props {
  batchNumber: string;
  expiryMonth: Month;
  expired?: boolean;
}

/** A batch as it is printed on the pack, so that staff can compare the screen with the strip in their hand. */
export function BatchLabel({ batchNumber, expiryMonth, expired = false }: Props) {
  return (
    <span className={expired ? 'batch-label is-expired' : 'batch-label'}>
      <span>
        <small>B.No.</small> {batchNumber}
      </span>{' '}
      <span>
        <small>{expired ? 'Expired' : 'Exp.'}</small> {printExpiry(expiryMonth)}
      </span>
    </span>
  );
}
