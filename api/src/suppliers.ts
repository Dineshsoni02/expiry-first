import { ObjectId } from 'mongodb';
import type { Store, Supplier } from './database.ts';
import { cleanName, nameKey } from './names.ts';
import { Refusal, notFound } from './refusal.ts';
import type { SupplierRequest, SupplierView } from './types.ts';

const DUPLICATE_KEY = 11000;

export async function listSuppliers(store: Store): Promise<SupplierView[]> {
  const suppliers = await store.suppliers.find().sort({ name: 1 }).toArray();
  return suppliers.map(toSupplierView);
}

export async function addSupplier(store: Store, request: SupplierRequest): Promise<SupplierView> {
  const supplier = { _id: new ObjectId(), ...toFields(request) };
  await refuseDuplicate(store.suppliers.insertOne(supplier));
  return toSupplierView(supplier);
}

export async function changeSupplier(
  store: Store,
  id: ObjectId,
  request: SupplierRequest,
): Promise<SupplierView> {
  const supplier = await refuseDuplicate(
    store.suppliers.findOneAndUpdate({ _id: id }, { $set: toFields(request) }, { returnDocument: 'after' }),
  );
  if (!supplier) throw notFound('supplier');
  return toSupplierView(supplier);
}

export function toSupplierView({ _id, name, opensAfterDays, closesAfterDays }: Supplier): SupplierView {
  return { id: _id.toHexString(), name, opensAfterDays, closesAfterDays };
}

function toFields({ name, opensAfterDays, closesAfterDays }: SupplierRequest): Omit<Supplier, '_id'> {
  return { name: cleanName(name), key: nameKey(name), opensAfterDays, closesAfterDays };
}

async function refuseDuplicate<T>(saving: Promise<T>): Promise<T> {
  try {
    return await saving;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === DUPLICATE_KEY) {
      throw new Refusal(409, 'supplier_exists', 'There already is a supplier with this name.', {
        fields: [{ field: 'name', message: 'There already is a supplier with this name.' }],
      });
    }
    throw error;
  }
}
