import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { Button } from '../../components/ui';
import { formatCurrency, currencySymbol } from '../../lib/format';
import { apiErrorMessage } from '../../lib/api';
import { tr } from '../../lib/tr';
import { mergeCategoryProducts } from './api';

type Row = { name: string; price: string; quantity: string };
const EMPTY: Row = { name: '', price: '', quantity: '' };
const num = (v: string) => Number(v.replace(/\s/g, '').replace(',', '.'));

/**
 * Remplace toute une catégorie du magasin ouvert par quelques fiches (nom,
 * prix, quantité). Ex. : toutes les montures deviennent « Monture Luneo ».
 */
export function MergeCategoryBar({ category, categoryLabel, branchId, count }: { category: string; categoryLabel: string; branchId: string; count: number }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([{ ...EMPTY }]);

  const mut = useMutation({
    mutationFn: (items: { name: string; sellPrice: number; quantity: number }[]) => mergeCategoryProducts({ category, branchId, items }),
    onSuccess: (res) => {
      qc.invalidateQueries();
      setRows([{ ...EMPTY }]);
      setOpen(false);
      alert(tr('ui.MergeCategoryBar.done', { merged: res.merged, deleted: res.deleted, deactivated: res.deactivated }));
    },
    onError: (e) => alert(apiErrorMessage(e)),
  });

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  if (!open) {
    return (
      <div className="mb-3">
        <Button className="h-8 px-3 text-xs" variant="outline" onClick={() => setOpen(true)}>
          {tr('ui.MergeCategoryBar.open', { category: categoryLabel })}
        </Button>
      </div>
    );
  }

  return (
    <div className="mb-3 space-y-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
      <p className="text-content">{tr('ui.MergeCategoryBar.intro', { count, category: categoryLabel })}</p>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input className="input h-8 w-56 py-0 text-xs" placeholder={tr('ui.MergeCategoryBar.name')} value={r.name} maxLength={200} onChange={(e) => set(i, { name: e.target.value })} />
          <input className="input h-8 w-36 py-0 text-xs" placeholder={`${tr('ui.MergeCategoryBar.price')} (${currencySymbol()})`} inputMode="numeric" value={r.price} onChange={(e) => set(i, { price: e.target.value.replace(/[^0-9\s.,]/g, '') })} />
          <input className="input h-8 w-28 py-0 text-xs" placeholder={tr('ui.MergeCategoryBar.quantity')} inputMode="numeric" value={r.quantity} onChange={(e) => set(i, { quantity: e.target.value.replace(/[^0-9]/g, '') })} />
          {rows.length > 1 && (
            <button type="button" className="text-content-faint hover:text-danger" aria-label={tr('ui.MergeCategoryBar.remove')} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {rows.length < 5 && (
          <Button className="h-8 px-3 text-xs" variant="ghost" onClick={() => setRows((rs) => [...rs, { ...EMPTY }])}>
            <Plus className="h-3.5 w-3.5" /> {tr('ui.MergeCategoryBar.addRow')}
          </Button>
        )}
        <Button
          className="h-8 px-3 text-xs"
          loading={mut.isPending}
          onClick={() => {
            const items = rows.map((r) => ({ name: r.name.trim(), sellPrice: num(r.price), quantity: num(r.quantity) }));
            const bad = items.some((it) => !it.name || !(it.sellPrice >= 0) || !Number.isInteger(it.quantity) || it.quantity < 0 || it.quantity > 1_000_000);
            if (bad || rows.some((r) => !r.price.trim() || !r.quantity.trim())) {
              alert(tr('ui.MergeCategoryBar.incomplete'));
              return;
            }
            if (new Set(items.map((it) => it.name.toLowerCase())).size !== items.length) {
              alert(tr('ui.MergeCategoryBar.duplicate'));
              return;
            }
            const list = items.map((it) => `\n• ${it.name} : ${formatCurrency(it.sellPrice)}, ${it.quantity}`).join('');
            if (confirm(tr('ui.MergeCategoryBar.confirm', { count, category: categoryLabel, list }))) mut.mutate(items);
          }}
        >
          {tr('ui.MergeCategoryBar.apply')}
        </Button>
        <Button className="h-8 px-3 text-xs" variant="ghost" onClick={() => setOpen(false)}>
          {tr('ui.MergeCategoryBar.cancel')}
        </Button>
      </div>
    </div>
  );
}
