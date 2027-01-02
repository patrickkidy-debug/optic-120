import { useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Target, Pencil, Check, Flame, TrendingUp, CalendarClock, Wallet, Rocket, History } from 'lucide-react';
import clsx from 'clsx';
import { Badge, Button } from '../ui';
import { NumberInput } from '../NumberInput';
import { formatCurrency } from '../../lib/format';
import { apiErrorMessage } from '../../lib/api';
import { setMonthlyTarget, type MonthTarget } from '../../features/optique/api';

/**
 * Poids d'un jour d'ouverture : lundi–vendredi = 1, samedi = ½ journée,
 * dimanche = fermé. Sert au rythme attendu, au « par jour restant » et à la
 * projection de fin de mois.
 */
function dayWeight(d: Date): number {
  const w = d.getDay();
  if (w === 0) return 0;
  if (w === 6) return 0.5;
  return 1;
}

type Goal = 'reached' | 'start' | 'ahead' | 'close' | 'behind';

function monthLabel(key: string, lang: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
}

function fmtDays(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}

export function MonthGoalCard({ mt, canEdit }: { mt: MonthTarget; canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'fr';
  const [editing, setEditing] = useState(mt.target <= 0 && canEdit);

  const calc = useMemo(() => {
    const [y, m] = mt.month.split('-').map(Number);
    const days = mt.byDay.length;
    const now = new Date();
    const sameMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
    const todayIdx = sameMonth ? now.getDate() - 1 : days - 1;
    const weights = Array.from({ length: days }, (_, i) => dayWeight(new Date(y, m - 1, i + 1)));
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    const beforeW = weights.slice(0, todayIdx).reduce((a, b) => a + b, 0);
    const todayW = weights[todayIdx] ?? 0;
    const afterW = weights.slice(todayIdx + 1).reduce((a, b) => a + b, 0);
    const daysLeftW = todayW + afterW;

    const { target, achieved, today } = mt;
    const pct = target > 0 ? (achieved / target) * 100 : 0;
    const remaining = Math.max(0, target - achieved);
    const perDay = daysLeftW > 0 ? remaining / daysLeftW : remaining;

    // Rythme : moyenne des jours d'ouverture déjà terminés (hors aujourd'hui).
    const avg = beforeW > 0 ? (achieved - today) / beforeW : null;
    // Projection unique, calculée par le serveur (prévision sur l'encaissé).
    const fc = mt.forecast;
    const projection = sameMonth ? fc.projection : achieved;
    const expectedShare = (beforeW + todayW / 2) / totalW;
    const expectedPct = expectedShare * 100;

    // Date estimée d'atteinte si la prévision se réalise.
    let etaDay: number | null = null;
    if (sameMonth && fc.expected.length && achieved < target) {
      let cum = achieved - today;
      for (let k = 0; k < fc.expected.length && etaDay === null; k++) {
        cum += fc.expected[k];
        if (cum >= target) etaDay = todayIdx + k + 1;
      }
    }

    let goal: Goal;
    if (target > 0 && achieved >= target) goal = 'reached';
    else if (projection === null) goal = 'start';
    else if (projection >= target) goal = 'ahead';
    else if (projection >= target * 0.85) goal = 'close';
    else goal = 'behind';

    // Courbes cumulées : objectif (au prorata des jours d'ouverture), réalisé, projection.
    const cumTarget: number[] = [];
    const cumReal: number[] = [];
    let wt = 0;
    let rt = 0;
    for (let i = 0; i < days; i++) {
      wt += weights[i];
      cumTarget.push((target * wt) / totalW);
      rt += mt.byDay[i] ?? 0;
      if (i <= todayIdx) cumReal.push(rt);
    }
    const cumProj: number[] = [];
    if (sameMonth && fc.expected.length) {
      let p = achieved - today;
      for (const e of fc.expected) {
        p += e;
        cumProj.push(p);
      }
    }

    return {
      y,
      m,
      days,
      todayIdx,
      pct,
      remaining,
      perDay,
      avg,
      projection,
      expectedPct,
      daysLeftW,
      etaDay,
      goal,
      cumTarget,
      cumReal,
      cumProj,
    };
  }, [mt]);

  const { target, achieved, today } = mt;
  const shownPct = Math.round(calc.pct);
  const barPct = Math.min(100, calc.pct);
  const projPct = calc.projection !== null && target > 0 ? Math.round((calc.projection / target) * 100) : null;

  const etaText =
    calc.etaDay !== null
      ? t('monthGoal.etaOn', {
          date: new Date(calc.y, calc.m - 1, calc.etaDay).toLocaleDateString(lang, { day: 'numeric', month: 'long' }),
        })
      : '';

  const message = (() => {
    switch (calc.goal) {
      case 'reached':
        return t('monthGoal.msgReached');
      case 'start':
        return t('monthGoal.msgStart');
      case 'ahead':
        return t('monthGoal.msgAhead', { eta: etaText });
      case 'close':
        return t('monthGoal.msgClose', { perDay: formatCurrency(Math.ceil(calc.perDay)) });
      default:
        return t('monthGoal.msgBehind', { perDay: formatCurrency(Math.ceil(calc.perDay)) });
    }
  })();
  const tips = t('monthGoal.tips', { returnObjects: true }) as unknown;
  const tipList = Array.isArray(tips) ? (tips as string[]) : [];
  const tip = tipList.length ? tipList[(calc.todayIdx + calc.m) % tipList.length] : '';

  const badge: { tone: 'success' | 'warning' | 'info'; label: string } =
    calc.goal === 'reached'
      ? { tone: 'success', label: t('monthGoal.badgeReached') }
      : calc.goal === 'ahead'
        ? { tone: 'success', label: t('monthGoal.badgeAhead') }
        : calc.goal === 'close'
          ? { tone: 'info', label: t('monthGoal.badgeClose') }
          : calc.goal === 'start'
            ? { tone: 'info', label: t('monthGoal.badgeStart') }
            : { tone: 'warning', label: t('monthGoal.badgeBehind') };

  const prev = mt.previous;
  const prevPct = prev.target > 0 ? Math.round((prev.achieved / prev.target) * 100) : null;

  // Chance d'atteindre l'objectif d'après la prévision.
  const chance =
    calc.goal === 'reached' || projPct === null
      ? null
      : projPct >= 100
        ? 'likely'
        : projPct >= 85
          ? 'possible'
          : 'hard';
  const fc = mt.forecast;
  const bestDay =
    fc.bestWeekday !== null
      ? new Date(2027, 0, 3 + fc.bestWeekday.weekday).toLocaleDateString(lang, { weekday: 'long' })
      : null;

  return (
    <div
      className="mt-6 card card-sticker p-5"
      style={{ '--sticker': calc.goal === 'reached' ? '#22c55e' : '#7c3aed' } as CSSProperties}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display font-bold text-content">
          <Target className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('monthGoal.titleForecast', { month: monthLabel(mt.month, lang) })}
        </h3>
        <div className="flex items-center gap-2">
          {target > 0 && <Badge tone={badge.tone}>{badge.label}</Badge>}
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-content-muted hover:bg-surface-2"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              {t('monthGoal.edit')}
            </button>
          )}
        </div>
      </div>

      {editing && canEdit && <TargetEditor mt={mt} lang={lang} onDone={() => setEditing(false)} />}

      {target <= 0 ? (
        <p className="mt-3 text-sm text-content-muted">{t('monthGoal.noTarget')}</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
            <p className="font-arcade text-[22px] leading-tight text-content">
              {formatCurrency(achieved)}{' '}
              <span className="text-sm text-content-faint">/ {formatCurrency(target)}</span>
            </p>
            <p className="font-arcade text-[28px] leading-none text-content">{shownPct}%</p>
          </div>

          <div
            className="relative mt-3 h-4 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuenow={shownPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('monthGoal.rate')}
          >
            <div
              className="h-full rounded-full transition-[width] duration-700"
              style={{ width: `${barPct}%`, background: 'linear-gradient(90deg,#7c3aed,#ec4899,#f97316)' }}
            />
            {calc.goal !== 'reached' && calc.expectedPct > 2 && calc.expectedPct < 98 && (
              <span
                aria-hidden
                title={t('monthGoal.expectedMark')}
                className="absolute inset-y-0 w-0.5 bg-content/50"
                style={{ left: `${calc.expectedPct}%` }}
              />
            )}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-content-faint">
            {[25, 50, 75, 100].map((s) => (
              <span
                key={s}
                className={clsx('inline-flex items-center gap-0.5', calc.pct >= s && 'font-semibold text-success')}
              >
                {calc.pct >= s && <Check className="h-3 w-3" aria-hidden="true" />}
                {s}%
              </span>
            ))}
          </div>

          <p className="mt-3 rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-content">
            <Flame className="mr-1.5 inline h-4 w-4 text-primary" aria-hidden="true" />
            {message}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Tile icon={Wallet} label={t('monthGoal.today')} value={formatCurrency(today)} />
            <Tile
              icon={Target}
              label={t('monthGoal.remaining')}
              value={calc.goal === 'reached' ? t('monthGoal.none') : formatCurrency(calc.remaining)}
            />
            <Tile
              icon={CalendarClock}
              label={t('monthGoal.perDay')}
              value={calc.goal === 'reached' ? '—' : formatCurrency(Math.ceil(calc.perDay))}
              hint={t('monthGoal.daysLeft', { days: fmtDays(calc.daysLeftW) })}
            />
            <Tile
              icon={TrendingUp}
              label={t('monthGoal.pace')}
              value={calc.avg === null ? '—' : formatCurrency(Math.round(calc.avg))}
              hint={calc.avg === null ? t('monthGoal.paceSoon') : undefined}
            />
            <Tile
              icon={Rocket}
              label={t('monthGoal.projection')}
              value={calc.projection === null ? '—' : formatCurrency(Math.round(calc.projection))}
              hint={
                projPct !== null
                  ? `${t('monthGoal.projectionPct', { pct: projPct })}${chance ? ` · ${t(`monthGoal.chance_${chance}`)}` : ''}`
                  : t('monthGoal.paceSoon')
              }
            />
            <Tile
              icon={History}
              label={t('monthGoal.lastMonth', { month: monthLabel(prev.month, lang) })}
              value={prevPct !== null ? `${prevPct}%` : formatCurrency(prev.achieved)}
              hint={prevPct !== null ? `${formatCurrency(prev.achieved)} / ${formatCurrency(prev.target)}` : t('monthGoal.noPrevTarget')}
            />
          </div>

          <GoalChart
            cumTarget={calc.cumTarget}
            cumReal={calc.cumReal}
            cumProj={calc.cumProj}
            todayIdx={calc.todayIdx}
            target={target}
          />

          {fc.next7.length > 0 && calc.goal !== 'reached' && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs font-semibold text-content">{t('monthGoal.next7Title')}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-content-faint">
                      <th className="py-1 pr-2 font-medium">{t('monthGoal.colDay')}</th>
                      <th className="py-1 pr-2 text-right font-medium">{t('monthGoal.colExpected')}</th>
                      <th className="py-1 text-right font-medium">{t('monthGoal.colNeeded')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fc.next7.map((d, k) => {
                      const [yy, mm, dd] = d.date.split('-').map(Number);
                      const label = new Date(yy, mm - 1, dd).toLocaleDateString(lang, {
                        weekday: 'short',
                        day: 'numeric',
                      });
                      const short = d.expected < d.needed;
                      if (k > 0 && d.expected === 0 && d.needed === 0) {
                        return (
                          <tr key={d.date} className="border-t border-content/10 text-content-faint">
                            <td className="py-1.5 pr-2 capitalize">{label}</td>
                            <td colSpan={2} className="py-1.5 text-right">{t('monthGoal.closed')}</td>
                          </tr>
                        );
                      }
                      return (
                        <tr key={d.date} className="border-t border-content/10">
                          <td className="py-1.5 pr-2 capitalize text-content">
                            {k === 0 ? t('monthGoal.todayShort') : label}
                          </td>
                          <td className="py-1.5 pr-2 text-right text-content-muted">{formatCurrency(d.expected)}</td>
                          <td className={clsx('py-1.5 text-right font-semibold', short ? 'text-warning' : 'text-success')}>
                            {formatCurrency(d.needed)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {bestDay && calc.goal !== 'reached' && (
            <p className="mt-3 text-xs text-content-muted">
              📅 {t('monthGoal.bestDay', { day: bestDay, amount: formatCurrency(fc.bestWeekday!.avg) })}
            </p>
          )}
          {tip && <p className="mt-2 text-xs text-content-muted">💡 {tip}</p>}
          <p className="mt-1 text-[11px] text-content-faint">
            {t(`monthGoal.method_${fc.method}`)} {t('monthGoal.footnote')}
          </p>
        </>
      )}
    </div>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Target;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-content-muted">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </p>
      <p className="mt-1 font-arcade text-[15px] leading-tight text-content">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-content-faint">{hint}</p>}
    </div>
  );
}

/** Courbe cumulée : objectif (pointillé), réalisé (plein), projection (pointillé coloré). */
function GoalChart({
  cumTarget,
  cumReal,
  cumProj,
  todayIdx,
  target,
}: {
  cumTarget: number[];
  cumReal: number[];
  cumProj: number[];
  todayIdx: number;
  target: number;
}) {
  const { t } = useTranslation();
  const n = cumTarget.length;
  if (n < 2) return null;
  const max = Math.max(target, ...cumReal, ...cumProj, 1) * 1.05;
  const W = 300;
  const H = 90;
  const x = (i: number) => (i / (n - 1)) * W;
  const yv = (v: number) => H - (v / max) * H;
  const path = (vals: number[], start = 0) =>
    vals.map((v, k) => `${k === 0 ? 'M' : 'L'}${x(start + k).toFixed(1)},${yv(v).toFixed(1)}`).join(' ');
  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24 w-full" aria-hidden="true">
        <defs>
          <linearGradient id="goalReal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#7c3aed" />
            <stop offset="1" stopColor="#ec4899" />
          </linearGradient>
        </defs>
        <line x1="0" x2={W} y1={yv(target)} y2={yv(target)} stroke="currentColor" strokeOpacity="0.15" />
        <path d={path(cumTarget)} fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        {cumProj.length > 1 && (
          <path d={path(cumProj, todayIdx)} fill="none" stroke="#f97316" strokeWidth="2" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
        )}
        <path d={path(cumReal)} fill="none" stroke="url(#goalReal)" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-content-faint">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-0.5 w-4 rounded" style={{ background: 'linear-gradient(90deg,#7c3aed,#ec4899)' }} />
          {t('monthGoal.legendReal')}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-0 w-4 border-t border-dashed border-content-faint" />
          {t('monthGoal.legendTarget')}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-0 w-4 border-t-2 border-dotted border-[#f97316]" />
          {t('monthGoal.legendProjection')}
        </span>
      </div>
    </div>
  );
}

function TargetEditor({ mt, lang, onDone }: { mt: MonthTarget; lang: string; onDone: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [cur, setCur] = useState(mt.target);
  const [next, setNext] = useState(mt.nextTarget);
  const mut = useMutation({
    mutationFn: async () => {
      if (cur !== mt.target) await setMonthlyTarget(mt.month, cur);
      if (next !== mt.nextTarget) await setMonthlyTarget(mt.nextMonth, next);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['branding'] });
      onDone();
    },
    onError: (e) => alert(apiErrorMessage(e)),
  });
  const row = (label: string, value: number, onChange: (n: number) => void) => (
    <label className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-sm capitalize text-content">{label}</span>
      <NumberInput value={value} onChange={onChange} className="input h-9 w-36 text-right" />
    </label>
  );
  return (
    <div className="mt-3 rounded-xl border p-3">
      <p className="mb-1 text-xs text-content-faint">{t('monthGoal.editHint')}</p>
      {row(monthLabel(mt.month, lang), cur, setCur)}
      {row(monthLabel(mt.nextMonth, lang), next, setNext)}
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="ghost" type="button" onClick={onDone}>
          {t('monthGoal.cancel')}
        </Button>
        <Button type="button" onClick={() => mut.mutate()} loading={mut.isPending}>
          {t('monthGoal.save')}
        </Button>
      </div>
    </div>
  );
}
