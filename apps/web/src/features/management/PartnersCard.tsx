import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Handshake, Plus, Trash2 } from 'lucide-react';
import { getAssociatesReport, saveAssociates, type Associate } from './api';
import { usePermission } from '../../store/auth';
import { apiErrorMessage } from '../../lib/api';
import { formatCurrency, displayLocale } from '../../lib/format';
import { Button } from '../../components/ui';
import { tr } from '../../lib/tr';

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(displayLocale(), { month: 'long', year: 'numeric' });
}

/**
 * Part des associés : résultat net du mois choisi (encaissé + assurances −
 * toutes les dépenses, tous magasins) et somme due à chaque associé.
 */
export function PartnersCard({ catLabel }: { catLabel: (v: string) => string }) {
  const qc = useQueryClient();
  const canEdit = usePermission('settings.branches.update');
  const [month, setMonth] = useState(currentMonth());
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Associate[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ['associates', month],
    queryFn: () => getAssociatesReport(month),
  });

  useEffect(() => {
    if (data && !editing) setDraft(data.partners.map(({ name, percent }) => ({ name, percent })));
  }, [data, editing]);

  const saveMut = useMutation({
    mutationFn: () => saveAssociates(draft.filter((p) => p.name.trim())),
    onSuccess: () => {
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['associates'] });
    },
    onError: (e) => alert(apiErrorMessage(e)),
  });

  const draftTotal = draft.reduce((s, p) => s + (Number(p.percent) || 0), 0);
  const isCurrent = month === currentMonth();

  return (
    <div className="card mb-6 p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Handshake className="h-5 w-5 text-primary" />
          <h3 className="font-display font-bold text-content">{tr('ui.PartnersCard.titre')}</h3>
        </div>
        <input
          type="month"
          className="input w-auto"
          value={month}
          max={currentMonth()}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </div>
      <p className="mb-4 text-xs text-content-faint">{tr('ui.PartnersCard.intro')}</p>

      {isLoading || !data ? (
        <p className="text-sm text-content-muted">…</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Calcul du net */}
          <div className="rounded-xl bg-surface-2 p-4 text-sm">
            <div className="mb-2 font-semibold capitalize text-content">
              {monthLabel(data.month)}
              {isCurrent && <span className="ml-2 text-xs font-normal normal-case text-warning">{tr('ui.PartnersCard.moisEnCours')}</span>}
            </div>
            <Row label={tr('ui.PartnersCard.encaisse')} value={formatCurrency(data.collected)} />
            {data.insurance > 0 && <Row label={tr('ui.PartnersCard.assurances')} value={`+ ${formatCurrency(data.insurance)}`} />}
            <Row label={tr('ui.PartnersCard.depenses')} value={`- ${formatCurrency(data.expenses)}`} tone="danger" />
            {data.byCategory.map((c) => (
              <Row key={c.category} label={catLabel(c.category)} value={formatCurrency(c.total)} small />
            ))}
            <div className="mt-2 border-t border-line pt-2">
              <Row
                label={tr('ui.PartnersCard.net')}
                value={formatCurrency(data.net)}
                tone={data.net >= 0 ? 'success' : 'danger'}
                bold
              />
            </div>
          </div>

          {/* Parts des associés */}
          <div className="text-sm">
            {!editing ? (
              <>
                {data.partners.length === 0 ? (
                  <p className="text-content-muted">{tr('ui.PartnersCard.aucunAssocie')}</p>
                ) : data.net <= 0 ? (
                  <p className="mb-3 font-semibold text-danger">{tr('ui.PartnersCard.rienAVerser')}</p>
                ) : null}
                {data.partners.map((p, i) => (
                  <div key={i} className="flex items-center justify-between border-b border-line py-2 last:border-0">
                    <span className="text-content">
                      {p.name} <span className="text-content-faint">({p.percent} %)</span>
                    </span>
                    <span className="font-display text-lg font-extrabold text-content">{formatCurrency(p.amount)}</span>
                  </div>
                ))}
                {data.partners.length > 0 && (
                  <div className="mt-3 space-y-1 rounded-xl bg-surface-2 p-3">
                    <Row label={`${tr('ui.PartnersCard.totalAssocies')} (${data.totalPercent} %)`} value={formatCurrency(data.totalShares)} bold />
                    <Row label={tr('ui.PartnersCard.resteEntreprise')} value={formatCurrency(data.remaining)} />
                  </div>
                )}
                {canEdit && (
                  <Button variant="outline" className="mt-3" onClick={() => {
                    setDraft(data.partners.length ? data.partners.map(({ name, percent }) => ({ name, percent })) : [{ name: '', percent: 15 }]);
                    setEditing(true);
                  }}>
                    {tr('ui.PartnersCard.gererAssocies')}
                  </Button>
                )}
              </>
            ) : (
              <>
                {draft.map((p, i) => (
                  <div key={i} className="mb-2 flex items-center gap-2">
                    <input
                      className="input flex-1"
                      placeholder={tr('ui.PartnersCard.nomAssocie')}
                      value={p.name}
                      onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      className="input w-24 text-right"
                      value={p.percent}
                      onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value) } : x)))}
                    />
                    <span className="text-content-faint">%</span>
                    <button
                      type="button"
                      className="btn-ghost h-8 w-8 rounded-lg p-0 text-danger"
                      onClick={() => setDraft(draft.filter((_, j) => j !== i))}
                      aria-label={tr('ui.PartnersCard.retirer')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-ghost mb-3 inline-flex items-center gap-1 text-sm text-primary"
                  onClick={() => setDraft([...draft, { name: '', percent: 15 }])}
                >
                  <Plus className="h-4 w-4" /> {tr('ui.PartnersCard.ajouterAssocie')}
                </button>
                <p className={`mb-3 text-xs ${draftTotal > 100 ? 'text-danger' : 'text-content-faint'}`}>
                  {tr('ui.PartnersCard.totalParts', { total: draftTotal })}
                </p>
                <div className="flex gap-2">
                  <Button onClick={() => saveMut.mutate()} loading={saveMut.isPending} disabled={draftTotal > 100}>
                    {tr('ui.PartnersCard.enregistrer')}
                  </Button>
                  <Button variant="outline" onClick={() => setEditing(false)}>{tr('ui.PartnersCard.annuler')}</Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, tone, bold, small }: { label: string; value: string; tone?: 'danger' | 'success'; bold?: boolean; small?: boolean }) {
  const color = tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : 'text-content';
  return (
    <div className={`flex items-center justify-between ${small ? 'pl-3 text-xs text-content-faint' : 'py-0.5'}`}>
      <span className={small ? '' : 'text-content-muted'}>{label}</span>
      <span className={small ? '' : `${color} ${bold ? 'font-display text-base font-extrabold' : 'font-semibold'}`}>{value}</span>
    </div>
  );
}
