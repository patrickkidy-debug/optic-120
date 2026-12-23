import { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Pencil, Trash2, Package, AlertTriangle, SlidersHorizontal, History, FileUp, FileSpreadsheet, FileText } from 'lucide-react';
import {
  productCreateSchema,
  type ProductCreateInput,
  lensBaseOptions,
  lensBasePrice,
  LENS_TREATMENTS,
  LENS_INDICES,
  lensLabel,
  DEFAULT_LENS_PRICING,
  isMadeToOrderCategory,
  type LensTreatmentKey,
} from '@oculo/shared-types';
import {
  listAllProducts,
  listProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  recategorizeProducts,
  bulkEditProducts,
  getStock,
  adjustStock,
  type Product,
  type StockRow,
} from '../../features/optique/api';
import { listSuppliers } from '../../features/management/api';
import { ProductImportModal } from '../../features/optique/import/ProductImportModal';
import { exportProductsExcel, exportProductsPdf } from '../../features/optique/import/exportProducts';
import { useUIStore } from '../../store/ui';
import { usePermission, useAuthStore } from '../../store/auth';
import { apiErrorMessage } from '../../lib/api';
import { MergeCategoryBar } from '../../features/optique/MergeCategoryBar';
import { invalidateProductViews } from '../../lib/invalidate';
import { formatCurrency, formatDate, formatDateTime, toLocalDatetimeString, currencySymbol } from '../../lib/format';
import { PageHeader, Button, Modal, Field, Badge, PageLoader, EmptyState } from '../../components/ui';
import { StockHistoryModal } from './StockPage';
import { FrameCatalog, FrameDetail } from './FrameCatalog';
import { LensCatalog } from './LensCatalog';
import { FrameFormModal, LensFormModal, GenericProductFormModal } from './CatalogForms';
import { usePosStore } from '../../store/pos';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { trFr } from '../../lib/sharedLabels';
import { tr } from '../../lib/tr';

const CATEGORIES = [
  { value: 'MONTURE', get label() { return tr('ui.ProductsPage.montures'); } },
  { value: 'VERRE', get label() { return tr('ui.ProductsPage.verres'); } },
  { value: 'LENTILLE', get label() { return tr('ui.ProductsPage.lentilles'); } },
  { value: 'ACCESSOIRE', get label() { return tr('ui.ProductsPage.accessoires'); } },
  { value: 'ENTRETIEN', get label() { return tr('ui.ProductsPage.produitsDEntretien'); } },
  { value: 'SERVICE', label: 'Services' },
  { value: 'AUTRE', get label() { return tr('ui.ProductsPage.autres'); } },
];
const catLabel = (v: string) => CATEGORIES.find((c) => c.value === v)?.label ?? v;

export function ProductsPage() {
  const qc = useQueryClient();
  const canCreate = usePermission('optique.products.create');
  const canUpdate = usePermission('optique.products.update');
  const canDelete = usePermission('optique.products.delete');
  const canAdjust = usePermission('optique.stock.adjust');
  const canSell = usePermission('optique.sales.create');
  const branchId = useUIStore((s) => s.activeBranchId);

  const [searchParams] = useSearchParams();
  const catParam = searchParams.get('category') || '';
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(catParam);

  useEffect(() => {
    setCategory(catParam);
  }, [catParam]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [adjusting, setAdjusting] = useState<StockRow | null>(null);
  const [historyRow, setViewingHistory] = useState<{ productId: string; name: string } | null>(null);
  // Formulaires dédiés du catalogue visuel (monture / verre) et fiche monture.
  const [frameForm, setFrameForm] = useState<{ product: Product | null } | null>(null);
  const [lensForm, setLensForm] = useState<{ product: Product | null } | null>(null);
  // Formulaire générique (même architecture que la monture) pour les 5 autres
  // familles : Lentilles, Accessoires, Entretien, Services, Autres.
  const [genericForm, setGenericForm] = useState<{ product: Product | null; category: string } | null>(
    null,
  );
  const [frameDetail, setFrameDetail] = useState<Product | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [moveTo, setMoveTo] = useState('MONTURE');
  const [bulkName, setBulkName] = useState('');
  const [bulkPrice, setBulkPrice] = useState('');
  const navigate = useNavigate();

  const recategorizeMut = useMutation({
    mutationFn: (to: string) => recategorizeProducts(category, to),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['products'] });
      alert(tr('ui.ProductsPage.countProduitSDeplaceS', { count: res.count, moveTo: catLabel(moveTo) }));
      setCategory(moveTo);
    },
    onError: (e) => alert(apiErrorMessage(e)),
  });

  const bulkMut = useMutation({
    mutationFn: (input: { name?: string; sellPrice?: number }) => bulkEditProducts({ category, branchId: branchId ?? undefined, ...input }),
    onSuccess: (res) => {
      // Tout recharger : la caisse et le stock affichent aussi ces noms et prix.
      qc.invalidateQueries();
      setBulkName('');
      setBulkPrice('');
      alert(tr('ui.ProductsPage.bulkDone', { count: res.count }));
    },
    onError: (e) => alert(apiErrorMessage(e)),
  });

  // listAllProducts enchaîne toutes les pages nécessaires côté client : plus
  // aucune troncature silencieuse, quelle que soit la taille du catalogue.
  const { data, isLoading } = useQuery({
    queryKey: ['products', branchId, search, category],
    queryFn: () =>
      listAllProducts({
        search: search || undefined,
        category: category || undefined,
        branchId: branchId ?? undefined,
      }),
  });

  // Quantités du magasin actif, indexées par produit, pour ajuster sans quitter le catalogue.
  const { data: stock } = useQuery({
    queryKey: ['stock', branchId],
    queryFn: () => getStock(branchId!, false),
    enabled: Boolean(branchId),
  });

  const filteredProducts = useMemo(() => {
    return (data?.items ?? []).filter((p) => !category || p.category === category);
  }, [data?.items, category]);

  const stockByProduct = useMemo(() => {
    const m = new Map<string, StockRow>();
    (stock ?? []).forEach((r) => m.set(r.productId, r));
    return m;
  }, [stock]);

  const categoryStats = useMemo(() => {
    // Dérivé de CATEGORIES : une famille absente d'ici n'aurait aucune
    // statistique et sa carte afficherait 0 référence / 0 en stock alors que
    // des produits existent — c'était le cas de l'entretien et des autres.
    const stats: Record<string, { count: number; totalStock: number; lastCreated: string | null }> =
      Object.fromEntries(
        CATEGORIES.map((c) => [c.value, { count: 0, totalStock: 0, lastCreated: null }]),
      );

    // Les cartes se calculent sur le STOCK du magasin, qui renvoie tous les
    // produits actifs sans pagination — et non sur la liste affichée, plafonnée
    // à 100 : sinon une famille entière peut afficher 0 alors qu'elle existe.
    (stock ?? []).forEach((r) => {
      const cat = r.category;
      if (stats[cat]) {
        stats[cat].count++;
        if (!r.unlimited) stats[cat].totalStock += r.quantity;
        const created = r.createdAt ?? null;
        if (created && (!stats[cat].lastCreated || created > stats[cat].lastCreated!)) {
          stats[cat].lastCreated = created;
        }
      }
    });

    return stats;
  }, [stock]);

  // Synthèse de la recherche : références trouvées + unités en stock cumulées.
  const searchSummary = useMemo(() => {
    if (!search.trim()) return null;
    const qty = filteredProducts.reduce((sum, p) => {
      const s = stockByProduct.get(p.id);
      return sum + (s && !s.unlimited ? s.quantity : 0);
    }, 0);
    return { refs: filteredProducts.length, qty };
  }, [search, filteredProducts, stockByProduct]);
  const rowFor = (p: Product): StockRow =>
    stockByProduct.get(p.id) ?? {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      brand: p.brand,
      category: p.category,
      sellPrice: Number(p.sellPrice),
      stockItemId: null,
      quantity: 0,
      minAlert: 0,
      low: false,
    };

  function buildExportRows() {
    return filteredProducts.map((p) => {
      const s = stockByProduct.get(p.id);
      return {
        sku: p.sku,
        name: p.name,
        category: catLabel(p.category),
        brand: p.brand,
        buyPrice: Number(p.buyPrice),
        sellPrice: Number(p.sellPrice),
        stock: s && !s.unlimited ? s.quantity : null,
      };
    });
  }

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  /**
   * Ouvre le formulaire adapté à la catégorie du produit : monture/verre
   * gardent leur assistant dédié, les 5 autres familles partagent le même
   * formulaire générique (même architecture, champs neutres).
   */
  function openProductForm(product: Product | null, cat: string) {
    if (cat === 'MONTURE') setFrameForm({ product });
    else if (cat === 'VERRE') setLensForm({ product });
    else setGenericForm({ product, category: cat });
  }

  function openEdit(p: Product) {
    openProductForm(p, p.category);
  }

  /** Duplique un produit : même fiche, sans identifiant ni référence. */
  function duplicateOf(p: Product): Product {
    return { ...p, id: '', sku: '' } as Product;
  }

  /** Envoie le produit en caisse, prêt à encaisser. */
  function sellProduct(p: Product) {
    const pos = usePosStore.getState();
    pos.addLine({ productId: p.id, name: p.name, sku: p.sku, unitPrice: Number(p.sellPrice), category: p.category });
    navigate('/optique/caisse');
  }

  const catalogActions = {
    onView: (p: Product) => setFrameDetail(p),
    onEdit: (p: Product) => openProductForm(p, p.category),
    onDuplicate: (p: Product) => openProductForm(duplicateOf(p), p.category),
    onSell: sellProduct,
    onDelete: canDelete
      ? (p: Product) => {
          if (confirm(tr('ui.ProductsPage.supprimerName', { name: p.name }))) removeMut.mutate(p.id);
        }
      : undefined,
  };

  const removeMut = useMutation({
    mutationFn: deleteProduct,
    // Le produit disparaît du catalogue : on rafraîchit le stock partout
    // (stock, caisse, étiquettes, tableau de bord, badge stock faible…).
    onSuccess: (res) => {
      invalidateProductViews(qc);
      // Un produit déjà vendu ne peut pas être effacé : on explique pourquoi.
      if (!res.deleted) {
        alert(
          tr('ui.ProductsPage.ceProduitFigureSurSoldlines', { soldLines: res.soldLines }),
        );
      }
    },
    onError: (e) => alert(apiErrorMessage(e)),
  });

  return (
    <div>
      <PageHeader
        title={tr('ui.ProductsPage.catalogueProduits')}
        subtitle={tr('ui.ProductsPage.monturesVerresLentillesEtAccessoires')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(canCreate || canUpdate) && (
              <Button variant="outline" onClick={() => setShowImport(true)}>
                <FileUp className="h-4 w-4" /> {tr('ui.ProductsPage.importer')}
              </Button>
            )}
            <Button variant="outline" onClick={() => exportProductsExcel(buildExportRows(), 'catalogue-produits.xlsx')}>
              <FileSpreadsheet className="h-4 w-4" /> Excel
            </Button>
            <Button variant="outline" onClick={() => exportProductsPdf(buildExportRows(), tr('ui.ProductsPage.catalogueProduits'))}>
              <FileText className="h-4 w-4" /> PDF
            </Button>
            {canCreate && (
              <Button
                onClick={() => {
                  // Le bouton suit la famille affichée. Sans filtre, on ne
                  // sait pas encore quelle catégorie saisir : le formulaire
                  // générique historique s'en charge (sélecteur de catégorie).
                  if (!category) openCreate();
                  else openProductForm(null, category);
                }}
              >
                <Plus className="h-4 w-4" />
                {category === 'MONTURE'
                  ? tr('ui.ProductsPage.ajouterUneMonture')
                  : category === 'VERRE'
                    ? tr('ui.ProductsPage.ajouterUnVerre')
                    : category
                      ? tr('ui.ProductsPage.ajouterCategory', { category: catLabel(category) })
                      : tr('ui.ProductsPage.nouveauProduit')}
              </Button>
            )}
          </div>
        }
      />

      {showImport && branchId && (
        <ProductImportModal branchId={branchId} onClose={() => setShowImport(false)} />
      )}

      {/* Visual Category Dashboard Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 mb-6">
        {CATEGORIES.map((c) => {
          const stats = categoryStats[c.value] || { count: 0, totalStock: 0, lastCreated: null };
          const isActive = category === c.value;
          return (
            <div
              key={c.value}
              onClick={() => setCategory(isActive ? '' : c.value)}
              className={`card cursor-pointer p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-card-md ${
                isActive ? 'border-primary ring-2 ring-primary/20 bg-primary/5' : 'hover:border-primary-soft'
              }`}
            >
              <p className="text-xs font-bold uppercase tracking-wider text-primary">{c.label}</p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-display text-2xl font-bold text-content">
                  {stats.count} <span className="text-xs font-normal text-content-muted">{tr('ui.ProductsPage.refS')}</span>
                </span>
                {c.value !== 'VERRE' && c.value !== 'SERVICE' && (
                  <span className="text-xs font-semibold text-content-muted">
                    {stats.totalStock} {tr('ui.ProductsPage.enStock')}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[10px] text-content-faint">
                {stats.lastCreated ? (
                  <>{tr('ui.ProductsPage.dernierEnreg')} <span className="font-medium text-content-muted">{formatDate(stats.lastCreated)}</span></>
                ) : (
                  tr('ui.ProductsPage.aucunProduitEnregistre')
                )}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-faint" />
          <input
            className="input pl-9"
            placeholder={tr('ui.ProductsPage.rechercher')}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              // Signale à la visite guidée "essayez de rechercher..." (étape démo).
              if (e.target.value.trim().length > 0) {
                window.dispatchEvent(
                  new CustomEvent('oculo-tour-action', { detail: { event: 'demo-search-product' } }),
                );
              }
            }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setCategory('')}
            className={`badge px-3 py-1.5 ${category === '' ? 'bg-primary text-white' : 'bg-surface-2 text-content-muted'}`}
          >
            {tr('ui.ProductsPage.tous')}
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              onClick={() => setCategory(c.value)}
              className={`badge px-3 py-1.5 ${category === c.value ? 'bg-primary text-white' : 'bg-surface-2 text-content-muted'}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Action de masse : déplacer toute la catégorie filtrée vers une autre —
          utile pour corriger un import où la catégorie n'a pas été détectée. */}
      {canUpdate && category && filteredProducts.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
          <span className="text-content">
            <b>{filteredProducts.length}</b> {tr('ui.ProductsPage.produitSDans')} <b>{catLabel(category)}</b>
          </span>
          <span className="text-content-faint">·</span>
          <span className="text-content-muted">{tr('ui.ProductsPage.deplacerToutVers')}</span>
          <select
            className="input h-8 w-auto py-0 text-xs"
            value={moveTo}
            onChange={(e) => setMoveTo(e.target.value)}
          >
            {CATEGORIES.filter((c) => c.value !== category).map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <Button
            className="h-8 px-3 text-xs"
            variant="outline"
            loading={recategorizeMut.isPending}
            onClick={() => {
              if (confirm(tr('ui.ProductsPage.deplacerLesLengthProduitS', { length: filteredProducts.length, category: catLabel(category), moveTo: catLabel(moveTo) }))) {
                recategorizeMut.mutate(moveTo);
              }
            }}
          >
            {tr('ui.ProductsPage.appliquer')}
          </Button>
        </div>
      )}

      {/* Action de masse : même nom et/ou même prix pour toute la catégorie du
          magasin ouvert. Masquée pendant une recherche : le serveur modifierait
          toute la catégorie, pas seulement les résultats affichés. */}
      {canUpdate && category && !search && filteredProducts.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
          <span className="text-content">{tr('ui.ProductsPage.bulkLabel', { category: catLabel(category) })}</span>
          <input
            className="input h-8 w-56 py-0 text-xs"
            placeholder={tr('ui.ProductsPage.bulkName')}
            value={bulkName}
            onChange={(e) => setBulkName(e.target.value)}
            maxLength={200}
          />
          <input
            className="input h-8 w-48 py-0 text-xs"
            placeholder={`${tr('ui.ProductsPage.bulkPrice')} (${currencySymbol()})`}
            inputMode="numeric"
            value={bulkPrice}
            onChange={(e) => setBulkPrice(e.target.value.replace(/[^0-9\s.,]/g, ''))}
          />
          <Button
            className="h-8 px-3 text-xs"
            variant="outline"
            loading={bulkMut.isPending}
            onClick={() => {
              const name = bulkName.trim();
              const raw = bulkPrice.replace(/\s/g, '').replace(',', '.');
              const price = raw === '' ? undefined : Number(raw);
              if ((!name && price === undefined) || (price !== undefined && !(price >= 0))) {
                alert(tr('ui.ProductsPage.bulkEmpty'));
                return;
              }
              const details =
                (name ? tr('ui.ProductsPage.bulkConfirmName', { name }) : '') +
                (price !== undefined ? tr('ui.ProductsPage.bulkConfirmPrice', { price: formatCurrency(price) }) : '');
              if (confirm(tr('ui.ProductsPage.bulkConfirm', { count: filteredProducts.length, category: catLabel(category), details }))) {
                bulkMut.mutate({ ...(name ? { name } : {}), ...(price !== undefined ? { sellPrice: price } : {}) });
              }
            }}
          >
            {tr('ui.ProductsPage.appliquer')}
          </Button>
        </div>
      )}

      {/* Regroupement : toute la catégorie du magasin devient quelques fiches
          (nom, prix, quantité). Il faut un magasin ouvert pour la quantité. */}
      {canUpdate && canAdjust && branchId && category && !search && filteredProducts.length > 0 && (
        <MergeCategoryBar category={category} categoryLabel={catLabel(category)} branchId={branchId} count={filteredProducts.length} />
      )}

      {/* listAllProducts charge tout le catalogue ; ce bandeau ne peut plus
          apparaître qu'au-delà de son garde-fou de sécurité (5000 produits). */}
      {data && data.total > data.items.length && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[color:var(--warning)]/30 bg-[color:var(--warning)]/10 px-3 py-2 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          <span className="text-content">
            {data.items.length} {tr('ui.ProductsPage.produitsAffichesSur')} <b>{data.total}</b> {tr('ui.ProductsPage.catalogueTresVolumineuxFiltrezPar')}
          </span>
        </div>
      )}

      {searchSummary && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
          <Search className="h-4 w-4 text-primary" />
          <span className="text-content">
            <b>{searchSummary.refs}</b> {tr('ui.ProductsPage.referenceSTrouveeS')}
          </span>
          <span className="text-content-faint">·</span>
          <span className="text-content">
            <b>{searchSummary.qty}</b> {tr('ui.ProductsPage.uniteSEnStockPour')}
          </span>
        </div>
      )}

      {isLoading ? (
        <PageLoader />
      ) : category === 'MONTURE' ? (
        <FrameCatalog
          products={filteredProducts}
          stockByProduct={stockByProduct}
          actions={catalogActions}
          canUpdate={canUpdate}
          canDelete={canDelete}
          canSell={canSell}
        />
      ) : category === 'VERRE' ? (
        <LensCatalog
          products={filteredProducts}
          actions={catalogActions}
          canUpdate={canUpdate}
          canDelete={canDelete}
          canSell={canSell}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={Package}
          title={tr('ui.ProductsPage.aucunProduit')}
          hint={tr('ui.ProductsPage.ajoutezVotrePremierProduitAu')}
          action={canCreate && <Button onClick={openCreate}><Plus className="h-4 w-4" /> {tr('ui.ProductsPage.nouveauProduit')}</Button>}
        />
      ) : (
        <div className="card overflow-x-auto">
          {filteredProducts.length === 0 ? (
            <div className="p-8 text-center text-sm text-content-muted">
              {tr('ui.ProductsPage.aucunProduitTrouveDansCette')}
            </div>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-content-faint">
                  <th className="table-cell font-semibold">{tr('ui.ProductsPage.produit')}</th>
                  <th className="table-cell font-semibold">{tr('ui.ProductsPage.reference')}</th>
                  <th className="table-cell font-semibold">{tr('ui.ProductsPage.categorie')}</th>
                  <th className="table-cell text-right font-semibold">{tr('ui.ProductsPage.prixDeVente')}</th>
                  <th className="table-cell text-center font-semibold">Stock</th>
                  <th className="table-cell text-right font-semibold">{tr('ui.ProductsPage.enregistreLe')}</th>
                  <th className="table-cell text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="border-b last:border-0 hover:bg-surface-2/50">
                    <td className="table-cell">
                      <div className="font-medium text-content">{p.name}</div>
                      {p.brand && <div className="text-xs text-content-faint">{p.brand}</div>}
                    </td>
                    <td className="table-cell font-mono text-xs text-content-muted">{p.sku}</td>
                    <td className="table-cell">
                      <Badge tone="info">{catLabel(p.category)}</Badge>
                    </td>
                    <td className="table-cell text-right font-semibold text-content">
                      {formatCurrency(Number(p.sellPrice))}
                    </td>
                    <td className="table-cell text-center">
                      {isMadeToOrderCategory(p.category) ? (
                        <span className="text-xs font-semibold text-content-muted">{tr('ui.ProductsPage.illimite')}</span>
                      ) : (() => {
                        const r = rowFor(p);
                        const content = (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="font-display text-base font-bold text-content">{r.quantity}</span>
                            {r.low && <Badge tone="danger">{tr('ui.ProductsPage.bas')}</Badge>}
                          </span>
                        );
                        return canAdjust && branchId ? (
                          <button
                            onClick={() => setAdjusting(r)}
                            className="btn-ghost inline-flex items-center gap-1.5 rounded-lg px-2 py-1"
                            title={tr('ui.ProductsPage.ajusterLaQuantite')}
                          >
                            {content}
                            <SlidersHorizontal className="h-3.5 w-3.5 text-content-faint" />
                          </button>
                        ) : (
                          content
                        );
                      })()}
                    </td>
                    <td className="table-cell text-right text-content-muted">
                      {p.createdAt ? formatDateTime(p.createdAt) : '—'}
                    </td>
                  <td className="table-cell">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setViewingHistory({ productId: p.id, name: p.name })}
                        className="btn-ghost h-8 w-8 rounded-lg p-0 text-primary"
                        title={tr('ui.ProductsPage.historiqueDesMouvements')}
                      >
                        <History className="h-4 w-4" />
                      </button>
                      {canUpdate && (
                        <button onClick={() => openEdit(p)} className="btn-ghost h-8 w-8 rounded-lg p-0">
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          onClick={() => {
                            if (confirm(tr('ui.ProductsPage.desactiverName', { name: p.name }))) removeMut.mutate(p.id);
                          }}
                          className="btn-ghost h-8 w-8 rounded-lg p-0 text-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        </div>
      )}

      {frameForm && (
        <FrameFormModal
          product={frameForm.product?.id ? frameForm.product : frameForm.product}
          branchId={branchId}
          stockRow={frameForm.product?.id ? stockByProduct.get(frameForm.product.id) : undefined}
          onClose={() => setFrameForm(null)}
        />
      )}
      {lensForm && (
        <LensFormModal
          product={lensForm.product}
          branchId={branchId}
          onClose={() => setLensForm(null)}
        />
      )}
      {genericForm && (
        <GenericProductFormModal
          product={genericForm.product}
          branchId={branchId}
          stockRow={genericForm.product?.id ? stockByProduct.get(genericForm.product.id) : undefined}
          category={genericForm.category}
          onClose={() => setGenericForm(null)}
        />
      )}
      {frameDetail && (
        <Modal open onClose={() => setFrameDetail(null)} title={frameDetail.name} size="lg">
          <FrameDetail p={frameDetail} stock={stockByProduct.get(frameDetail.id)} />
        </Modal>
      )}
      {modalOpen && (
        <ProductModal
          product={editing}
          branchId={branchId}
          stockRow={editing ? stockByProduct.get(editing.id) : undefined}
          onClose={() => setModalOpen(false)}
        />
      )}
      {adjusting && branchId && (
        <StockAdjustModal
          row={adjusting}
          branchId={branchId}
          onClose={() => setAdjusting(null)}
          onSaved={() => {
            invalidateProductViews(qc);
            setAdjusting(null);
          }}
        />
      )}
      {historyRow && branchId && (
        <StockHistoryModal
          row={historyRow}
          branchId={branchId}
          onClose={() => setViewingHistory(null)}
        />
      )}
    </div>
  );
}

function StockAdjustModal({
  row,
  branchId,
  onClose,
  onSaved,
}: {
  row: StockRow;
  branchId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [qty, setQty] = useState(row.quantity);
  const [minAlert, setMinAlert] = useState(row.minAlert);
  const [error, setError] = useState('');
  const delta = qty - row.quantity;

  const mut = useMutation({
    mutationFn: () => adjustStock({ productId: row.productId, branchId, delta, minAlert }),
    onSuccess: onSaved,
    onError: (e) => setError(apiErrorMessage(e)),
  });

  return (
    <Modal open onClose={onClose} title={tr('ui.ProductsPage.stockName', { name: row.name })} size="sm">
      <div className="space-y-4">
        <div className="rounded-xl bg-surface-2 p-3 text-center">
          <p className="text-xs text-content-muted">{tr('ui.ProductsPage.quantiteEnStock')}</p>
          <p className="font-display text-2xl font-bold text-content">{row.quantity}</p>
          {delta !== 0 && (
            <p className="mt-1 text-xs text-content-faint">
              {tr('ui.ProductsPage.mouvement')} <span className="font-semibold text-content">{delta > 0 ? `+${delta}` : delta}</span>
            </p>
          )}
        </div>
        <Field label={tr('ui.ProductsPage.nouvelleQuantite')}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-outline h-10 w-10 p-0 text-lg"
              onClick={() => setQty((q) => Math.max(0, q - 1))}
            >
              −
            </button>
            <input
              type="number"
              min={0}
              className="input text-center"
              value={qty}
              onChange={(e) => setQty(Math.max(0, parseInt(e.target.value || '0', 10)))}
            />
            <button
              type="button"
              className="btn-outline h-10 w-10 p-0 text-lg"
              onClick={() => setQty((q) => q + 1)}
            >
              +
            </button>
          </div>
        </Field>
        <Field label={tr('ui.ProductsPage.seuilDAlerteStockBas')}>
          <input
            type="number"
            min={0}
            className="input"
            value={minAlert}
            onChange={(e) => setMinAlert(Math.max(0, parseInt(e.target.value || '0', 10)))}
          />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {tr('ui.ProductsPage.annuler')}
          </Button>
          <Button
            onClick={() => mut.mutate()}
            loading={mut.isPending}
            disabled={delta === 0 && minAlert === row.minAlert}
          >
            {tr('ui.ProductsPage.enregistrer')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ProductModal({
  product,
  branchId,
  stockRow,
  onClose,
}: {
  product: Product | null;
  branchId: string | null;
  stockRow?: StockRow;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const pricing = user?.tenantLensPricing ?? DEFAULT_LENS_PRICING;
  const [serverError, setServerError] = useState('');
  const attrs = (product?.attributes ?? {}) as {
    lensBase?: string;
    lensTypeName?: string;
    treatments?: LensTreatmentKey[];
    index?: string;
    supplier?: string;
  };
  // Attributs spécifiques aux verres, stockés dans product.attributes.
  const [lensBase, setLensBase] = useState<string>(attrs.lensBase ?? '');
  const [lensTypeName, setLensTypeName] = useState(attrs.lensTypeName ?? '');
  const [typeOther, setTypeOther] = useState<boolean>(Boolean(attrs.lensTypeName));
  const [treatments, setTreatments] = useState<LensTreatmentKey[]>(attrs.treatments ?? []);
  const [lensIndex, setLensIndex] = useState<string>(attrs.index ?? '');
  const [indexOther, setIndexOther] = useState<boolean>(
    Boolean(attrs.index && !LENS_INDICES.some((i) => i.id === attrs.index)),
  );
  const [supplier, setSupplier] = useState(attrs.supplier ?? '');
  // Plus de téléversement de photo : on conserve celles déjà enregistrées.
  const photoUrl = product?.photoUrl ?? '';
  const photos = product?.photos ?? [];
  const [supplierOther, setSupplierOther] = useState(false);
  // Stock du magasin actif : quantité + seuil d'alerte, réglables dès la création.
  const [qty, setQty] = useState(stockRow?.quantity ?? 0);
  const [minAlert, setMinAlert] = useState(stockRow?.minAlert ?? 0);

  const { data: suppliers } = useQuery({ queryKey: ['suppliers'], queryFn: listSuppliers });

  const defaultCreatedAt = product?.createdAt
    ? toLocalDatetimeString(product.createdAt)
    : toLocalDatetimeString(new Date());

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<ProductCreateInput>({
    resolver: zodResolver(productCreateSchema),
    defaultValues: product
      ? {
          sku: product.sku,
          name: product.name,
          category: product.category as ProductCreateInput['category'],
          brand: product.brand ?? '',
          buyPrice: Number(product.buyPrice),
          sellPrice: Number(product.sellPrice),
          photoUrl: product.photoUrl ?? '',
          photos: product.photos ?? [],
          createdAt: defaultCreatedAt,
        }
      : {
          category: 'MONTURE',
          buyPrice: 0,
          sellPrice: 0,
          createdAt: defaultCreatedAt,
        },
  });

  const category = watch('category');
  const isLens = category === 'VERRE';
  // Verres et accessoires : référence auto-générée, on masque le champ SKU.
  const hideSku = category === 'VERRE' || category === 'ACCESSOIRE';

  // Barème verres : prix suggéré = prix du type de base × indice + traitements.
  // Le prix de vente reste librement modifiable en dessous.
  function suggestPrice(base: string, treats: LensTreatmentKey[], idx: string): number {
    const mult = LENS_INDICES.find((i) => i.id === idx)?.mult ?? 1;
    const treatSum = treats.reduce((s, t) => s + (pricing[t] ?? 0), 0);
    return Math.round(lensBasePrice(pricing, base) * mult + treatSum);
  }
  function applyLens(base: string, treats: LensTreatmentKey[], idx: string) {
    setLensBase(base);
    setTreatments(treats);
    setLensIndex(idx);
    if (base) {
      setValue('sellPrice', suggestPrice(base, treats, idx), { shouldValidate: true });
      if (!getValues('name')?.trim()) setValue('name', lensLabel(pricing, base, treats));
    }
  }
  function toggleTreatment(k: LensTreatmentKey) {
    applyLens(
      lensBase,
      treatments.includes(k) ? treatments.filter((t) => t !== k) : [...treatments, k],
      lensIndex,
    );
  }

  // Alerte doublon en direct : on vérifie la référence (SKU) à la lettre près, insensible à la casse.
  const skuValue = (watch('sku') ?? '').trim();
  const [debouncedSku, setDebouncedSku] = useState(skuValue);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSku(skuValue), 300);
    return () => clearTimeout(t);
  }, [skuValue]);
  const { data: skuMatches } = useQuery({
    queryKey: ['product-sku-check', debouncedSku],
    queryFn: () => listProducts({ search: debouncedSku }),
    enabled: debouncedSku.length > 0,
  });
  const dupProduct =
    debouncedSku.length > 0
      ? skuMatches?.items.find(
          (p) => p.sku.trim().toLowerCase() === debouncedSku.toLowerCase() && p.id !== product?.id,
        )
      : undefined;

  const mut = useMutation({
    mutationFn: async (values: ProductCreateInput) => {
      // Type de base + traitements + fournisseur rangés dans attributes (verre uniquement).
      const withAttrs: ProductCreateInput = isLens
        ? {
            ...values,
            attributes: {
              ...(lensBase ? { lensBase } : {}),
              ...(typeOther && lensTypeName.trim() ? { lensTypeName: lensTypeName.trim() } : {}),
              ...(treatments.length ? { treatments } : {}),
              ...(lensIndex ? { index: lensIndex } : {}),
              ...(supplier ? { supplier } : {}),
            },
          }
        : values;

      const payload = {
        ...withAttrs,
        photoUrl: photoUrl || undefined,
        photos: photos.length ? photos : undefined,
        createdAt: values.createdAt ? new Date(values.createdAt).toISOString() : undefined,
      };

      const saved = product
        ? await updateProduct(product.id, payload)
        : await createProduct(payload, branchId ?? undefined);
      // Appliquer le stock du magasin actif si la quantité ou le seuil ont changé.
      // (Pas pour les verres : stock illimité.)
      if (branchId && !isLens) {
        const currentQty = stockRow?.quantity ?? 0;
        const currentAlert = stockRow?.minAlert ?? 0;
        const delta = qty - currentQty;
        if (delta !== 0 || minAlert !== currentAlert) {
          await adjustStock({ productId: saved.id, branchId, delta, minAlert });
        }
      }
      return saved;
    },
    onSuccess: () => {
      // Rafraîchit aussitôt le stock partout (caisse, devis, étiquettes…).
      invalidateProductViews(qc);
      onClose();
    },
    onError: (e) => setServerError(apiErrorMessage(e)),
  });

  return (
    <Modal open onClose={onClose} title={product ? tr('ui.ProductsPage.modifierLeProduit') : tr('ui.ProductsPage.nouveauProduit')}>
      <form onSubmit={handleSubmit((v) => mut.mutate(v))} className="space-y-4">

        <Field label={tr('ui.ProductsPage.nomDuProduit')}>
          <input className="input" {...register('name')} />
          {errors.name && <p className="mt-1 text-xs text-danger">{trFr(errors.name.message)}</p>}
        </Field>
        <div className={hideSku ? '' : 'grid grid-cols-2 gap-3'}>
          {!hideSku && (
            <Field label={tr('ui.ProductsPage.referenceSku')}>
              <input
                className={`input ${dupProduct ? 'border-danger focus:border-danger' : ''}`}
                {...register('sku')}
              />
              {errors.sku && <p className="mt-1 text-xs text-danger">{trFr(errors.sku.message)}</p>}
              {dupProduct && (
                <p className="mt-1 flex items-start gap-1 text-xs text-danger">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{tr('ui.ProductsPage.referenceDejaEnregistreePour')} {dupProduct.name} ».</span>
                </p>
              )}
            </Field>
          )}
          <Field label={tr('ui.ProductsPage.categorie')}>
            <select className="input" {...register('category')}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr('ui.ProductsPage.marqueOptionnel')}>
            <input className="input" {...register('brand')} />
          </Field>
          <Field label={tr('ui.ProductsPage.dateDEnregistrement')}>
            <input type="datetime-local" className="input" {...register('createdAt')} />
          </Field>
        </div>

        {/* Verres : type de base + traitements → prix synchronisé depuis les Réglages. */}
        {isLens && (
          <div className="space-y-3 rounded-xl border border-primary/25 bg-primary-soft/25 p-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr('ui.ProductsPage.typeDeVerre')}>
                <select
                  className="input"
                  value={typeOther ? '__other__' : lensBase}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '__other__') {
                      setTypeOther(true);
                      setLensBase('');
                    } else {
                      setTypeOther(false);
                      setLensTypeName('');
                      applyLens(v, treatments, lensIndex);
                    }
                  }}
                >
                  <option value="">{tr('ui.ProductsPage.choisir')}</option>
                  {lensBaseOptions(pricing).map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label} — {formatCurrency(b.price)}
                    </option>
                  ))}
                  <option value="__other__">{tr('ui.ProductsPage.autrePreciser')}</option>
                </select>
                {typeOther && (
                  <input
                    className="input mt-2"
                    placeholder={tr('ui.ProductsPage.exBifocalMiDistance')}
                    value={lensTypeName}
                    onChange={(e) => {
                      setLensTypeName(e.target.value);
                      if (!getValues('name')?.trim() && e.target.value.trim())
                        setValue('name', tr('ui.ProductsPage.verreValue', { value: e.target.value.trim() }));
                    }}
                  />
                )}
              </Field>
              <Field label={tr('ui.ProductsPage.indiceAmincissement')}>
                {indexOther ? (
                  <input
                    className="input"
                    placeholder={tr('ui.ProductsPage.ex159')}
                    value={lensIndex}
                    onChange={(e) => setLensIndex(e.target.value)}
                  />
                ) : (
                  <select
                    className="input"
                    value={lensIndex}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === '__other__') {
                        setIndexOther(true);
                        setLensIndex('');
                      } else applyLens(lensBase, treatments, v);
                    }}
                  >
                    <option value="">{tr('ui.ProductsPage.indice')}</option>
                    {LENS_INDICES.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.label}
                      </option>
                    ))}
                    <option value="__other__">{tr('ui.ProductsPage.autre')}</option>
                  </select>
                )}
              </Field>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-content-muted">{tr('ui.ProductsPage.traitements')}</p>
              <div className="flex flex-wrap gap-1.5">
                {LENS_TREATMENTS.map((tr) => {
                  const on = treatments.includes(tr.key);
                  return (
                    <button
                      key={tr.key}
                      type="button"
                      onClick={() => toggleTreatment(tr.key)}
                      className={`badge px-2.5 py-1 text-xs ${on ? 'bg-primary text-white' : 'bg-surface-2 text-content-muted'}`}
                    >
                      {tr.label} +{formatCurrency(pricing[tr.key])}
                    </button>
                  );
                })}
              </div>
            </div>
            {lensBase && (
              <p className="text-xs text-content-muted">
                {tr('ui.ProductsPage.prixSuggere')}{' '}
                <span className="font-semibold text-content">
                  {formatCurrency(suggestPrice(lensBase, treatments, lensIndex))}
                </span>{' '}
                {tr('ui.ProductsPage.modifiableCiDessous')}
              </p>
            )}
            <Field label={tr('ui.ProductsPage.fournisseur')}>
              {supplierOther || (suppliers && suppliers.length === 0) ? (
                <input
                  className="input"
                  placeholder={tr('ui.ProductsPage.exEssilorZeiss')}
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                />
              ) : (
                <select
                  className="input"
                  value={supplier}
                  onChange={(e) => {
                    if (e.target.value === '__other__') {
                      setSupplier('');
                      setSupplierOther(true);
                    } else setSupplier(e.target.value);
                  }}
                >
                  <option value="">{tr('ui.ProductsPage.choisir')}</option>
                  {suppliers?.map((s) => (
                    <option key={s.id} value={s.name}>{s.name}</option>
                  ))}
                  <option value="__other__">{tr('ui.ProductsPage.autre')}</option>
                </select>
              )}
            </Field>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={tr('ui.ProductsPage.prixDAchatFcfa', { currency: currencySymbol() })}>
            <input className="input" type="number" step="1" {...register('buyPrice', { valueAsNumber: true })} />
          </Field>
          <Field label={tr('ui.ProductsPage.prixDeVenteFcfa', { currency: currencySymbol() })}>
            <input className="input" type="number" step="1" {...register('sellPrice', { valueAsNumber: true })} />
            {errors.sellPrice && <p className="mt-1 text-xs text-danger">{trFr(errors.sellPrice.message)}</p>}
          </Field>
        </div>

        {/* Stock du magasin actif : quantité initiale (ou courante) + seuil d'alerte.
            Masqué pour les verres (stock illimité, fabriqués sur commande). */}
        {branchId && !isLens && (
          <div className="rounded-xl border border-line bg-surface-2/40 p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-content-faint">
              {tr('ui.ProductsPage.stockMagasinActif')}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label={product ? tr('ui.ProductsPage.quantiteEnStock') : tr('ui.ProductsPage.quantiteInitiale')}>
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={qty}
                  onChange={(e) => setQty(Math.max(0, parseInt(e.target.value || '0', 10)))}
                />
              </Field>
              <Field label={tr('ui.ProductsPage.seuilDAlerteStockBas')}>
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={minAlert}
                  onChange={(e) => setMinAlert(Math.max(0, parseInt(e.target.value || '0', 10)))}
                />
              </Field>
            </div>
          </div>
        )}

        {serverError && <p className="text-sm text-danger">{serverError}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tr('ui.ProductsPage.annuler')}
          </Button>
          <Button type="submit" loading={mut.isPending} disabled={!!dupProduct}>
            {tr('ui.ProductsPage.enregistrer')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
