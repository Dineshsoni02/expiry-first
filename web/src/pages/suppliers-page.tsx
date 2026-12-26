import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api.ts';
import { Page } from '../components/page.tsx';
import { Empty, Loaded } from '../components/states.tsx';
import { Example, SupplierDialog } from '../components/supplier-dialog.tsx';
import { describeTerms } from '../format.ts';
import type { SupplierView } from '../shared.ts';

export function SuppliersPage() {
  const [editing, setEditing] = useState<SupplierView | 'new' | null>(null);
  const query = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.get<SupplierView[]>('/suppliers'),
  });
  return (
    <Page
      title="Suppliers"
      about="Each supplier takes stock back only for some time around the expiry."
      actions={
        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            setEditing('new');
          }}
        >
          Add a supplier
        </button>
      }
    >
      <Loaded query={query} what="the suppliers">
        {(suppliers) =>
          suppliers.length === 0 ? (
            <Empty title="No supplier yet">
              <p>Add the suppliers you buy from, with the time in which they take stock back.</p>
            </Empty>
          ) : (
            <ul className="panel supplier-list">
              {suppliers.map((supplier) => (
                <li key={supplier.id}>
                  <div>
                    <h2>{supplier.name}</h2>
                    <p>Takes stock back {describeTerms(supplier)}.</p>
                    <p className="soft small">
                      <Example terms={supplier} />
                    </p>
                  </div>
                  <button
                    type="button"
                    className="button"
                    aria-label={`Change ${supplier.name}`}
                    onClick={() => {
                      setEditing(supplier);
                    }}
                  >
                    Change
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && (
        <SupplierDialog
          {...(editing === 'new' ? {} : { supplier: editing })}
          close={() => {
            setEditing(null);
          }}
        />
      )}
    </Page>
  );
}
