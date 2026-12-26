import { expect, test } from 'vitest';
import { readDeliveryCsv } from '../src/delivery-csv.ts';

const HEADER = 'medicine,batch,expiry,quantity,purchase price,mrp,supplier';

test('reads a file with every column', () => {
  expect(
    readDeliveryCsv(`${HEADER}\nParacetamol 500 mg,P101,03/2027,10,18.40,25.00,Example Agency\n`),
  ).toEqual([
    {
      medicine: 'Paracetamol 500 mg',
      batchNumber: 'P101',
      expiry: '03/2027',
      quantity: '10',
      purchasePrice: '18.40',
      mrp: '25.00',
      supplier: 'Example Agency',
    },
  ]);
});

test('copes with what spreadsheets write', () => {
  const text = [
    '\uFEFFMRP (Rs),Supplier Name,Item Name,Batch No.,Exp Date,Qty,Free,Purchase_Rate',
    '"1,250.00","Example, Agency",Insulin 40 IU,I7,Mar-27,2,0,"1,010.50"',
    ',,,,,,,',
    '',
  ].join('\r\n');
  expect(readDeliveryCsv(text)).toEqual([
    {
      medicine: 'Insulin 40 IU',
      batchNumber: 'I7',
      expiry: 'Mar-27',
      quantity: '2',
      purchasePrice: '1,010.50',
      mrp: '1,250.00',
      supplier: 'Example, Agency',
    },
  ]);
});

test('a row that is too short keeps empty cells, which are reported later', () => {
  expect(readDeliveryCsv(`${HEADER}\nParacetamol 500 mg,P101`)[0]).toMatchObject({
    expiry: '',
    supplier: '',
  });
});

test.each([
  ['', 'empty'],
  [HEADER, 'no rows'],
  ['medicine,batch,expiry\nA,B,03/2027', 'Missing: quantity, purchase price, mrp, supplier'],
  [`${HEADER}\n"Paracetamol,P101`, 'cannot be read|CSV file that can be read'],
  ['PK\u0003\u0004 workbook', 'Excel workbook'],
  [`${HEADER}\n${'A,B,03/2027,1,1,1,S\n'.repeat(1001)}`, '1001 rows'],
])('a file that cannot be used is refused: %#', (text, message) => {
  expect(() => readDeliveryCsv(text)).toThrow(new RegExp(message));
});
