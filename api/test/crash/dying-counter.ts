/**
 * Saves a bill with the real code and kills its own process on the way, as a power cut would. The driver
 * announces each command, so no hook in the app is needed for this.
 */
import { ObjectId } from 'mongodb';
import { type OrderLine, saveBill } from '../../src/billing.ts';
import { openStore } from '../../src/database.ts';
import { NOW } from '../now.ts';

const [url = '', diesAt = '', medicineId = '', quantity = '', requestKey = ''] = process.argv.slice(2);
const store = await openStore(url, { monitorCommands: true });

if (diesAt === 'before-the-bill-is-written') {
  store.client.on('commandStarted', ({ commandName, command }) => {
    if (commandName === 'insert' && command.insert === 'bills') process.kill(process.pid, 'SIGKILL');
  });
}
if (diesAt === 'before-the-answer') {
  store.client.on('commandSucceeded', ({ commandName }) => {
    if (commandName === 'commitTransaction') process.kill(process.pid, 'SIGKILL');
  });
}

const line: OrderLine = {
  medicineId: new ObjectId(medicineId),
  quantity: Number(quantity),
  chosenByHand: false,
};
await saveBill(store, [line], requestKey, NOW);
throw new Error('The process was supposed to be dead by now.');
