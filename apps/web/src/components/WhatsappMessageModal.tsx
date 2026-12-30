import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { SALE_WA_STAGES, type SaleWaStage, type WaMessageLang } from '@oculo/shared-types';
import { getCustomer, type CustomerDetail } from '../features/optique/api';
import { useAuthStore } from '../store/auth';
import { formatCurrency } from '../lib/format';
import { openWhatsappText, waMessageLangs, waStageText } from '../lib/whatsapp';
import { Button, Modal } from './ui';
import { tr } from '../lib/tr';

/**
 * Fenêtre d'envoi WhatsApp depuis la fiche d'un client : toutes les étapes du
 * parcours (bienvenue, devis, vente, commande, lunettes prêtes, relance de
 * récupération, retrait, relance de paiement, suivi, renouvellement,
 * anniversaire). Le texte vient des modèles de l'établissement, rempli avec la
 * dernière pièce utile du client, et reste modifiable avant l'envoi.
 */
export function WhatsappMessageModal({
  customer,
  onClose,
}: {
  customer: { id: string; firstName: string; phone?: string | null };
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const langs = waMessageLangs(user?.tenantCountryCode);
  const [lang, setLang] = useState<WaMessageLang | undefined>(langs[0]);
  const [stage, setStage] = useState<SaleWaStage | null>(null);
  const [text, setText] = useState('');

  const { data: detail, isLoading } = useQuery({
    queryKey: ['customer', customer.id],
    queryFn: () => getCustomer(customer.id),
  });

  const ctx = useMemo(() => buildContext(detail), [detail]);
  const suggested = ctx.suggested;

  // Étape proposée d'office selon le dossier (lunettes prêtes, reste à payer…).
  useEffect(() => {
    if (detail && stage === null) setStage(suggested);
  }, [detail, stage, suggested]);

  useEffect(() => {
    if (!stage) return;
    const base = { client: customer.firstName, etablissement: user?.tenantName ?? 'OculoSaaS' };
    setText(waStageText(stage, { ...base, ...ctx.varsFor(stage) }, lang));
  }, [stage, lang, ctx, customer.firstName, user?.tenantName]);

  function send() {
    if (openWhatsappText(customer.phone, text)) onClose();
  }

  return (
    <Modal open onClose={onClose} title={`${tr('ui.WhatsappMessageModal.titre')} · ${customer.firstName}`} size="lg">
      {isLoading ? (
        <p className="text-sm text-content-muted">{tr('ui.WhatsappMessageModal.chargement')}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[220px_1fr]">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-content-faint">{tr('ui.WhatsappMessageModal.etape')}</p>
            <div className="flex flex-col gap-1">
              {SALE_WA_STAGES.map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStage(st.key)}
                  className={`rounded-lg px-3 py-2 text-left text-sm transition ${
                    stage === st.key ? 'bg-primary text-white' : 'hover:bg-surface-2 text-content'
                  }`}
                >
                  {st.label}
                  {st.key === suggested && (
                    <span className={`ml-1 text-[11px] ${stage === st.key ? 'text-white/80' : 'text-success'}`}>
                      · {tr('ui.WhatsappMessageModal.suggere')}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col">
            {langs.length > 1 && (
              <div className="mb-2 flex items-center gap-2 text-sm">
                <span className="text-content-muted">{tr('ui.WhatsappMessageModal.langue')}</span>
                {langs.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLang(l)}
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${lang === l ? 'bg-primary text-white' : 'bg-surface-2 text-content'}`}
                  >
                    {l.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-content-faint">{tr('ui.WhatsappMessageModal.message')}</p>
            <textarea
              rows={12}
              className="input flex-1 resize-y text-sm"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <p className="mt-2 text-[11px] text-content-faint">{tr('ui.WhatsappMessageModal.astuce')}</p>
            <div className="mt-3 flex justify-end">
              <Button onClick={send} disabled={!text.trim()} className="bg-[#25D366] hover:bg-[#1ebe5b]">
                <MessageCircle className="h-4 w-4" /> {tr('ui.WhatsappMessageModal.ouvrir')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Dernières pièces utiles du dossier et étape conseillée. */
function buildContext(detail: CustomerDetail | undefined) {
  const sales = (detail?.sales ?? []).filter((s) => s.status !== 'CANCELLED');
  const lastQuote = sales.find((s) => s.type === 'QUOTE');
  const realSales = sales.filter((s) => s.type === 'SALE');
  const lastSale = realSales[0];
  const unpaid = realSales.find((s) => Number(s.totalAmount) - Number(s.paidAmount) > 0);
  const orders = detail?.lensOrders ?? [];
  const lastOrder = orders[0];
  const readyOrder = orders.find((o) => o.status === 'READY');
  const deliveredOrder = orders.find((o) => o.status === 'DELIVERED');

  const saleVars = (s?: { number: string; totalAmount: string; paidAmount: string }): Record<string, string> => {
    if (!s) return {};
    const total = Number(s.totalAmount);
    const paid = Number(s.paidAmount);
    return {
      numero: s.number,
      montant: formatCurrency(total),
      paye: paid > 0 ? formatCurrency(paid) : '',
      reste: total - paid > 0 ? formatCurrency(total - paid) : '',
    };
  };

  const varsFor = (stage: SaleWaStage): Record<string, string> => {
    switch (stage) {
      case 'quote':
        return saleVars(lastQuote);
      case 'sale_paid':
        return saleVars(lastSale);
      case 'payment_reminder':
        return saleVars(unpaid ?? lastSale);
      case 'lens_ready':
      case 'pickup_reminder':
        return { numero: (readyOrder ?? lastOrder)?.number ?? '' };
      case 'lens_delivered':
        return { numero: (deliveredOrder ?? lastOrder)?.number ?? '' };
      case 'lens_ordered':
        return { numero: lastOrder?.number ?? '' };
      default:
        return {};
    }
  };

  const suggested: SaleWaStage = readyOrder
    ? 'pickup_reminder'
    : unpaid
      ? 'payment_reminder'
      : sales.length === 0 && orders.length === 0
        ? 'welcome'
        : 'followup';

  return { varsFor, suggested };
}
