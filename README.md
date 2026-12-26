# Expiry First

[![CI](https://github.com/Dineshsoni02/expiry-first/actions/workflows/ci.yml/badge.svg)](https://github.com/Dineshsoni02/expiry-first/actions/workflows/ci.yml)

Stock and billing for the owner of a small medical shop in India with one to three billing counters.

Medicines arrive in batches with different expiry dates. Staff sell the strip in front, so older batches expire on the shelf. Suppliers take stock back only for some time around the expiry, and that time is easily missed. Both cost the shop money.

Expiry First tells the counter which batch to take from the shelf, and shows the owner what has to go back to a supplier before it is too late.

![A bill for five packs of paracetamol. Two are taken from the batch that expires in January, three from the one that expires in November.](docs/billing.png)

![The start page with the value of the stock for each expiry month and four things to do today.](docs/today.png)

## Try it

You need Node 22.18 or later and Docker.

```sh
npm ci
docker compose up -d --wait   # MongoDB 8 on port 27100
npm run sample-data           # a made-up shop, relative to today's date
npm run dev                   # then open http://localhost:5100
```

1. **Billing:** type `para 650`, Enter, `5`, Enter. Two packs come from the batch that expires next month and three from a later one. Ctrl + Enter saves the bill.
2. **Bills:** open that bill and cancel it. The packs go back into the same two batches.
3. **Stock, Receive stock:** load `examples/delivery.csv`. Two rows have mistakes and one names an unknown supplier. Nothing is saved until every row is right.
4. **Returns:** tick a batch and mark it as returned.

`npm run sample-data -- --remove` empties the shop, and `docker compose down -v` deletes the database. To use the app from other counters, copy `.env.example` to `.env`, set `HOST=0.0.0.0`, run `npm run build` and `npm start`, and open port 4100 of that computer by its IP address.

## How it works

Express with TypeScript, MongoDB as a replica set with one member, React with Vite.

- **Two counters, one last strip.** Taking the stock and writing the bill is one [MongoDB transaction](https://www.mongodb.com/docs/manual/core/transactions/) ([billing.ts](api/src/billing.ts)). When two bills want the same batch, MongoDB aborts one of them. That one runs again, sees what is left, and is refused if it is not enough.
- **The same bill twice.** The browser makes up a key for each bill, and the key is saved in the same transaction ([transaction.ts](api/src/transaction.ts)). A double click or a repeat after a timeout gets the first bill back. While an answer is missing, the page keeps the bill as it was sent, even after a reload ([saving.ts](web/src/saving.ts)).
- **What the staff hold in their hand.** The bill names the batches that were on the screen. If another counter took them in the meantime, it is refused and the new batches are shown.
- **Every change is recorded** with its reason and the quantity after it, by the only function that changes quantities ([ledger.ts](api/src/ledger.ts)). `npm run check-ledger` recounts all of it.
- **Expiry.** `03/2027` means usable until the last day of March 2027 ([Drugs Rules, 1945](https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2022/drug_rules/Drugs%20Rules,%201945.pdf), explanation to rule 96), in the shop's time zone.
- **Return windows** are a setting for each supplier, in days before or after the expiry. Money is stored in whole paise.

## Results

`npm run oversell` lets bills start at the same moment, once with a plain version that reads the stock, subtracts and writes it back ([naive-bill.ts](api/scripts/naive-bill.ts)), and once with the app. The stock is synthetic. Measured on one Windows 11 PC that was also doing other work, with MongoDB 8.0.40 in Docker and Node 22.24:

| Every round                              | Rounds | Packs in stock | Sold by read-then-write | Sold by this app |
| ---------------------------------------- | -----: | -------------: | ----------------------: | ---------------: |
| 1 bill for the last pack                 |    200 |            200 |                     200 |              200 |
| 2 bills for the last pack                |    200 |            200 |      400 (200 too many) |              200 |
| 3 bills of 2 packs, 4 left in 2 batches  |    200 |            800 |     1200 (400 too many) |              800 |
| 50 bills of 1 pack, 20 left in 3 batches |     20 |            400 |     1000 (600 too many) |              400 |

- **The price is time**, because a bill that collides has to start again. A single bill took 21 ms instead of 15 ms, the later of two colliding bills 30 ms instead of 18 ms, and the last of 50 took 1.2 s instead of 65 ms (medians).
- **The plain version fails only when two bills overlap.** With the second bill 2 ms after the first, it sold the last pack twice in 17 of 100 rounds, with 5 ms in 3, and with 10 ms in none. That window grows with the load: in another run on the same PC, 2 of 100 rounds still failed with 20 ms. With three counters this is rare, but nobody would notice it: the stock would just stop matching the shelf.

## Tests

`npm test` runs against the MongoDB in Docker: the rules, the API, colliding bills, an app that is killed in the middle of a bill, and a database that goes away and comes back. `npm run test:e2e` uses the built app in Chrome, with double clicks, lost answers and two counters, and checks every page for accessibility at 1280 and 390 pixels. CI runs both, and the measurement, on Ubuntu.

## Limits

- Nobody uses it yet.
- There are no user accounts, tax invoices, printing or prescriptions, and only one shop. Once it is open to the other counters, everybody in that network can use it, so it must not be reachable from the internet.
- It sells whole packs at their MRP, without cut strips or discounts.
- When the app dies in the middle of a bill, the batches of that bill are blocked until MongoDB [drops the transaction](https://www.mongodb.com/docs/manual/reference/parameters/#mongodb-parameter-param.transactionLifetimeLimitSeconds), up to 23 seconds later.
- There is one database without a second copy, and no backup.
- The value for each month is what the shop paid for the packs on the shelf, not a forecast of what will expire.
- Two spellings of a medicine are two medicines, apart from capitals, spaces and hyphens, and cannot be merged later.

## Similar tools

[Marg ERP](https://care.margcompusoft.com/margerp/inventory-reports/30305/1/how-to-view-near-expiry-report-in-marg-software), made for Indian shops, reports what expires soon. [Odoo](https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/inventory/warehouses_storage/removal_strategies/fefo.html) and [ERPNext](https://docs.frappe.io/erpnext/pick-list) can pick stock by expiry. They do much more. This app only answers which strip to take now and what has to go back this week. How the others handle two counters selling the last pack was not compared.

## License

[MIT](LICENSE)
