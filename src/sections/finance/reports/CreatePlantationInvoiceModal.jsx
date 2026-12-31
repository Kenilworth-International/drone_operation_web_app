import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  useGetInvoiceOrganizationsQuery,
  useGetInvoiceTaxTypesQuery,
  useGetPlantationInvoiceDraftMutation,
  useGetPlantationPreInvoiceDraftMutation,
  useGetPlantationFinalInvoiceDraftMutation,
  useCreatePlantationInvoiceMutation,
  useLazyGetPlantationInvoiceByIdQuery,
  useGetPlantationInvoiceEmailRecipientsMutation,
  useSendPlantationInvoiceEmailMutation,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import { useGetFuelCategoriesQuery } from '../../../api/services/assetsApi';
import '../../../styles/plantationInvoice.css';
import '../../../styles/invoiceFlows.css';
import {
  applyMissionRatesToLineItems,
  mergeDraftWithWorkSummaryLines,
} from './plantationInvoiceLineItems';
import {
  BASE_FUEL_PRICE,
  FUEL_LITERS_PER_HA,
  billingMonthFromPeriodEnd,
  applyFuelSurchargeToDraft,
  fuelSurchargeRatePerHa,
  isBillableServiceLine,
  sumInvoiceLinePlans,
  sumInvoiceLineHa,
} from './plantationInvoiceFuelSurcharge';

const formatMoney = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatMonthLabel(dateStr) {
  const raw = String(dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw || 'M-2';
  const [y, m] = raw.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Prefer Petrol 92 (official code or name), else first priced category. */
function findDefaultFuelCategory(categories = []) {
  const list = Array.isArray(categories) ? categories : [];
  const byCode = list.find((c) => String(c.official_fuel_type_code || '') === 'petrol_92');
  if (byCode) return byCode;
  const byName = list.find((c) =>
    /petrol\s*92|92\s*octane|octane\s*92/i.test(String(c.category || ''))
  );
  if (byName) return byName;
  return list.find((c) => c.unit_price != null && c.unit_price !== '') || list[0] || null;
}

function fuelCategoryPrice(category) {
  const n = Number(category?.unit_price);
  return Number.isFinite(n) ? n : null;
}

/** "Select all" checkbox with an indeterminate state when only some items are ticked. */
function SelectAllToggle({ total, selected, onChange, label = 'Select all' }) {
  const allOn = total > 0 && selected >= total;
  const some = selected > 0 && selected < total;
  return (
    <label className="inv-email-recipients__all">
      <input
        type="checkbox"
        checked={allOn}
        ref={(el) => {
          if (el) el.indeterminate = some;
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {label} ({selected}/{total})
      </span>
    </label>
  );
}

function computePreviewTaxes(subtotal, taxTypes, selectedIds) {
  const selected = taxTypes.filter((t) => selectedIds.includes(Number(t.id)));
  const sorted = [...selected].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
  const lines = [];
  let taxTotal = 0;
  let running = subtotal;
  for (const tax of sorted) {
    const base = tax.apply_on === 'subtotal' ? subtotal : running;
    const taxAmount = Math.round(base * (Number(tax.rate_percent) / 100) * 100) / 100;
    lines.push({
      tax_type_id: tax.id,
      tax_name: tax.tax_name,
      rate_percent: tax.rate_percent,
      net_amount: Math.round(base * 100) / 100,
      tax_amount: taxAmount,
    });
    taxTotal = Math.round((taxTotal + taxAmount) * 100) / 100;
    running = Math.round((running + taxAmount) * 100) / 100;
  }
  return { tax_lines: lines, tax_total: taxTotal, total: Math.round((subtotal + taxTotal) * 100) / 100 };
}

/**
 * mode: 'post' (default / final from work summary), 'pre' (advance), 'final' (reconciled)
 */
export default function CreatePlantationInvoiceModal({
  open,
  onClose,
  onCreated,
  plantationId,
  plantationName,
  estateIds,
  startDate,
  endDate,
  missionFilter,
  workSummaryRows,
  estateMeta,
  mode = 'post',
  haPerPlan = 15,
  onHaPerPlanChange,
  linkedPreInvoiceId = null,
  defaultSendEmail = false,
}) {
  const { data: organizations = [] } = useGetInvoiceOrganizationsQuery(undefined, { skip: !open });
  const { data: taxTypes = [] } = useGetInvoiceTaxTypesQuery(undefined, { skip: !open });
  const { data: fuelCategories = [] } = useGetFuelCategoriesQuery(undefined, { skip: !open });
  const [fetchDraft, { isLoading: postDraftLoading }] = useGetPlantationInvoiceDraftMutation();
  const [fetchPreDraft, { isLoading: preDraftLoading }] = useGetPlantationPreInvoiceDraftMutation();
  const [fetchFinalDraft, { isLoading: finalDraftLoading }] = useGetPlantationFinalInvoiceDraftMutation();
  const [createInvoice, { isLoading: saving }] = useCreatePlantationInvoiceMutation();
  const [loadInvoice] = useLazyGetPlantationInvoiceByIdQuery();
  const [fetchEmailRecipients] = useGetPlantationInvoiceEmailRecipientsMutation();
  const [sendInvoiceEmail, { isLoading: sendingEmail }] = useSendPlantationInvoiceEmailMutation();

  const draftLoading = postDraftLoading || preDraftLoading || finalDraftLoading;
  const isPre = mode === 'pre';
  const isFinal = mode === 'final' || mode === 'post';

  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [overlayReady, setOverlayReady] = useState(false);
  const [organizationId, setOrganizationId] = useState('');
  const [selectedTaxIds, setSelectedTaxIds] = useState([]);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [includeFuelSurcharge, setIncludeFuelSurcharge] = useState(false);
  const [selectedFuelCategoryId, setSelectedFuelCategoryId] = useState('');
  const [monthlyFuelPrice, setMonthlyFuelPrice] = useState('');
  const [fuelPriceSource, setFuelPriceSource] = useState('none');
  const [fuelSourceInvoiceNo, setFuelSourceInvoiceNo] = useState(null);
  const [billingMonth, setBillingMonth] = useState(null);
  const [localHaPerPlan, setLocalHaPerPlan] = useState(String(haPerPlan ?? 15));
  const [sprayRateInput, setSprayRateInput] = useState('');
  const [spreadRateInput, setSpreadRateInput] = useState('');
  const [scoutRateInput, setScoutRateInput] = useState('');
  const [manualPriorCredit, setManualPriorCredit] = useState('');
  const [sendEmail, setSendEmail] = useState(Boolean(defaultSendEmail));
  const [emailRecipients, setEmailRecipients] = useState(null);
  const [selectedPlantationContactIds, setSelectedPlantationContactIds] = useState([]);
  const [selectedEstateContactIds, setSelectedEstateContactIds] = useState({});
  /** Plantation attachments: invoice PDF + optional full work summary. */
  const [plantationAttach, setPlantationAttach] = useState({ invoice: true, workSummary: true });
  /** Per-estate attachments: statement and/or work summary (neither = skip estate email). */
  const [estateAttach, setEstateAttach] = useState({});
  const fuelDefaultsAppliedRef = useRef(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const workSummaryRowsRef = useRef(workSummaryRows);
  workSummaryRowsRef.current = workSummaryRows;
  const estateMetaRef = useRef(estateMeta);
  estateMetaRef.current = estateMeta;

  const estateIdsKey = useMemo(
    () =>
      [...new Set((estateIds || []).map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0))]
        .sort((a, b) => a - b)
        .join(','),
    [estateIds]
  );

  /**
   * Only estates actually on this document:
   * - Final/CN: billed Ha > 0
   * - Pre: estates with scheduled plans that month (plan_count / estimated Ha)
   */
  const emailEstateIdsKey = useMemo(() => {
    if (!draft) return '';
    const fromBilling = (draft.billing_ha_by_estate || [])
      .filter((e) => {
        const ha =
          (Number(e.Spray) || 0) + (Number(e.Spread) || 0) + (Number(e.Scout) || 0);
        const plans = Number(e.plan_count) || 0;
        return ha > 0.0001 || plans > 0;
      })
      .map((e) => Number(e.estate_id))
      .filter((id) => Number.isFinite(id) && id > 0);
    const fromLines = (draft.line_items || [])
      .map((li) => Number(li.estate_id))
      .filter((id) => Number.isFinite(id) && id > 0);
    const fromPlanGroups = (draft.plan_groups || [])
      .filter((g) => (Number(g.plan_count) || 0) > 0)
      .map((g) => Number(g.estate_id))
      .filter((id) => Number.isFinite(id) && id > 0);
    const ids = [...new Set([...fromBilling, ...fromLines, ...fromPlanGroups])].sort(
      (a, b) => a - b
    );
    return ids.join(',');
  }, [draft]);

  useEffect(() => {
    setLocalHaPerPlan(String(haPerPlan ?? 15));
  }, [haPerPlan, open]);

  useEffect(() => {
    if (!open) {
      setDraft(null);
      setLoadError(null);
      setOverlayReady(false);
      setSelectedFuelCategoryId('');
      setMonthlyFuelPrice('');
      setFuelPriceSource('none');
      setFuelSourceInvoiceNo(null);
      setIncludeFuelSurcharge(false);
      setSprayRateInput('');
      setSpreadRateInput('');
      setScoutRateInput('');
      setManualPriorCredit('');
      setSendEmail(Boolean(defaultSendEmail));
      setEmailRecipients(null);
      setSelectedPlantationContactIds([]);
      setSelectedEstateContactIds({});
      setPlantationAttach({ invoice: true, workSummary: true });
      setEstateAttach({});
      fuelDefaultsAppliedRef.current = false;
      return undefined;
    }
    const t = window.setTimeout(() => setOverlayReady(true), 200);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open || !plantationId || !draft) return undefined;
    const estates = emailEstateIdsKey
      ? emailEstateIdsKey.split(',').map((v) => Number(v)).filter((n) => n > 0)
      : [];
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchEmailRecipients({
          plantationId,
          estateIds: estates,
        }).unwrap();
        if (cancelled) return;
        setEmailRecipients(data || null);
        setSelectedPlantationContactIds(
          (data?.plantationContacts || []).filter((c) => c.billEnabled).map((c) => c.id)
        );
        const estateMap = {};
        const attachMap = {};
        (data?.estates || []).forEach((est) => {
          estateMap[est.estateId] = (est.contacts || [])
            .filter((c) => c.billEnabled)
            .map((c) => c.id);
          attachMap[est.estateId] = { statement: true, workSummary: true };
        });
        setSelectedEstateContactIds(estateMap);
        setEstateAttach(attachMap);
        setPlantationAttach({ invoice: true, workSummary: true });
      } catch {
        if (!cancelled) setEmailRecipients(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, plantationId, draft, emailEstateIdsKey, fetchEmailRecipients]);

  useEffect(() => {
    if (!open || !plantationId || !estateIdsKey) return undefined;

    const estates = estateIdsKey.split(',').map((v) => Number(v));
    let cancelled = false;

    const load = async () => {
      setLoadError(null);
      try {
        let data;
        if (isPre) {
          data = await fetchPreDraft({
            plantation_id: plantationId,
            start_date: startDate,
            end_date: endDate,
            estates,
            ha_per_plan: Number(localHaPerPlan) || 15,
          }).unwrap();
        } else if (mode === 'final') {
          data = await fetchFinalDraft({
            plantation_id: plantationId,
            start_date: startDate,
            end_date: endDate,
            estates,
            pre_invoice_id: linkedPreInvoiceId || undefined,
            mission_filter: missionFilter || 'all',
          }).unwrap();
          data = mergeDraftWithWorkSummaryLines(data, {
            summaryStyle: true,
            rows: workSummaryRowsRef.current,
            estateIds: estates,
            estateMeta: estateMetaRef.current,
            plantation: data?.plantation,
            missionFilter: missionFilter || 'all',
            periodEnd: endDate,
            endDate,
          });
        } else {
          data = await fetchDraft({
            plantation_id: plantationId,
            start_date: startDate,
            end_date: endDate,
            estates,
            mission_filter: missionFilter || 'all',
          }).unwrap();
          data = mergeDraftWithWorkSummaryLines(data, {
            summaryStyle: true,
            rows: workSummaryRowsRef.current,
            estateIds: estates,
            estateMeta: estateMetaRef.current,
            plantation: data?.plantation,
            missionFilter: missionFilter || 'all',
            periodEnd: endDate,
            endDate,
          });
        }

        if (cancelled) return;

        if (data?.active_conflict || data?.can_create === false) {
          const no = data?.active_conflict?.invoice_no;
          toast.error(
            no
              ? `Invoice #${no} is already active for these estates/period. Void it under Invoices & Payments first.`
              : 'An active invoice already exists for these estates/period. Void it first.',
            { autoClose: 8000 }
          );
        }

        const month = data?.billing_month || billingMonthFromPeriodEnd(endDate);
        const fuelCfg = data?.fuel_price_config || {};
        const histSource = String(fuelCfg.price_source || 'none');
        setBillingMonth(month);
        setDraft(data);
        const systemCredits = Array.isArray(data?.prior_credits)
          ? data.prior_credits.filter((c) => c && c.id != null && Number(c.id) > 0)
          : [];
        if (systemCredits.length > 0) {
          setManualPriorCredit('');
        }
        const plant = data?.plantation || {};
        setSprayRateInput(
          plant.spray_rate != null && plant.spray_rate !== '' ? String(plant.spray_rate) : ''
        );
        setSpreadRateInput(
          plant.spread_rate != null && plant.spread_rate !== '' ? String(plant.spread_rate) : ''
        );
        setScoutRateInput(
          plant.scout_rate != null && plant.scout_rate !== '' ? String(plant.scout_rate) : ''
        );
        setSelectedFuelCategoryId('');
        setFuelPriceSource(histSource);
        setFuelSourceInvoiceNo(fuelCfg.source_invoice_no || null);
        if (fuelCfg.fuel_price != null && fuelCfg.fuel_price !== '') {
          // Saved / previous billing price for this month — show and allow edit.
          setMonthlyFuelPrice(String(fuelCfg.fuel_price));
          setIncludeFuelSurcharge(true);
          fuelDefaultsAppliedRef.current = true;
        } else {
          setMonthlyFuelPrice('');
          setIncludeFuelSurcharge(false);
          fuelDefaultsAppliedRef.current = false;
        }
        setInvoiceNo(data?.suggested_invoice_no || '');
        const today = new Date().toISOString().slice(0, 10);
        setInvoiceDate(today);
        const due = new Date();
        due.setDate(due.getDate() + 10);
        setDueDate(due.toISOString().slice(0, 10));
      } catch (err) {
        if (cancelled) return;
        const msg = err?.data?.message || err?.message || 'Failed to build invoice draft';
        setLoadError(msg);
        toast.error(msg);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
    // localHaPerPlan is refreshed via Recalculate for pre; opening uses current value once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    plantationId,
    estateIdsKey,
    startDate,
    endDate,
    missionFilter,
    mode,
    linkedPreInvoiceId,
    fetchDraft,
    fetchPreDraft,
    fetchFinalDraft,
  ]);

  const reloadPreDraft = async () => {
    if (!isPre || !plantationId || !estateIds?.length) return;
    try {
      const data = await fetchPreDraft({
        plantation_id: plantationId,
        start_date: startDate,
        end_date: endDate,
        estates: estateIds,
        ha_per_plan: Number(localHaPerPlan) || 15,
      }).unwrap();
      const plant = data?.plantation || {};
      const applied = applyMissionRatesToLineItems(data?.line_items || [], {
        sprayRate: sprayRateInput,
        spreadRate: spreadRateInput,
        scoutRate: scoutRateInput,
      });
      setDraft({
        ...data,
        line_items: applied.line_items,
        subtotal: applied.subtotal,
        plantation: {
          ...plant,
          spray_rate: sprayRateInput !== '' ? Number(sprayRateInput) : plant.spray_rate,
          spread_rate: spreadRateInput !== '' ? Number(spreadRateInput) : plant.spread_rate,
          scout_rate: scoutRateInput !== '' ? Number(scoutRateInput) : plant.scout_rate,
        },
      });
      onHaPerPlanChange?.(Number(localHaPerPlan) || 15);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to refresh pre-invoice draft');
    }
  };

  const missionsOnInvoice = useMemo(() => {
    const set = new Set();
    for (const line of draft?.line_items || []) {
      if (!line || line.line_type === 'fuel_surcharge') continue;
      const m = String(line.mission_type || '');
      if (m === 'Spray' || m === 'Spread' || m === 'Scout') set.add(m);
    }
    for (const g of draft?.plan_groups || []) {
      const m = String(g.mission_type || '');
      if (m === 'Spray' || m === 'Spread' || m === 'Scout') set.add(m);
    }
    const billing = draft?.billing_ha || {};
    if (Number(billing.Spray) > 0) set.add('Spray');
    if (Number(billing.Spread) > 0) set.add('Spread');
    if (Number(billing.Scout) > 0) set.add('Scout');
    return set;
  }, [draft]);

  const applyRatesToDraft = (nextSpray, nextSpread, nextScout) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const applied = applyMissionRatesToLineItems(prev.line_items || [], {
        sprayRate: nextSpray,
        spreadRate: nextSpread,
        scoutRate: nextScout,
      });
      const completedApplied = Array.isArray(prev.completed_line_items)
        ? applyMissionRatesToLineItems(prev.completed_line_items, {
            sprayRate: nextSpray,
            spreadRate: nextSpread,
            scoutRate: nextScout,
          })
        : null;
      return {
        ...prev,
        line_items: applied.line_items,
        subtotal: applied.subtotal,
        completed_line_items: completedApplied ? completedApplied.line_items : prev.completed_line_items,
        plantation: {
          ...(prev.plantation || {}),
          spray_rate: nextSpray !== '' && nextSpray != null ? Number(nextSpray) : prev.plantation?.spray_rate,
          spread_rate:
            nextSpread !== '' && nextSpread != null ? Number(nextSpread) : prev.plantation?.spread_rate,
          scout_rate: nextScout !== '' && nextScout != null ? Number(nextScout) : prev.plantation?.scout_rate,
        },
      };
    });
  };

  const handleMissionRateChange = (mission, value) => {
    const spray = mission === 'Spray' ? value : sprayRateInput;
    const spread = mission === 'Spread' ? value : spreadRateInput;
    const scout = mission === 'Scout' ? value : scoutRateInput;
    if (mission === 'Spray') setSprayRateInput(value);
    if (mission === 'Spread') setSpreadRateInput(value);
    if (mission === 'Scout') setScoutRateInput(value);
    applyRatesToDraft(spray, spread, scout);
  };

  const currentRates = useMemo(() => {
    const plant = draft?.plantation || {};
    return {
      Spray: plant.current_spray_rate ?? null,
      Spread: plant.current_spread_rate ?? null,
      Scout: plant.current_scout_rate ?? null,
    };
  }, [draft]);

  const swapToCurrentRate = (mission) => {
    const current = currentRates[mission];
    if (current == null || current === '') return;
    const value = String(current);
    const spray = mission === 'Spray' ? value : sprayRateInput;
    const spread = mission === 'Spread' ? value : spreadRateInput;
    const scout = mission === 'Scout' ? value : scoutRateInput;
    if (mission === 'Spray') setSprayRateInput(value);
    if (mission === 'Spread') setSpreadRateInput(value);
    if (mission === 'Scout') setScoutRateInput(value);
    applyRatesToDraft(spray, spread, scout);
  };

  const rateRows = useMemo(() => {
    const rows = [];
    if (missionsOnInvoice.has('Spray')) {
      rows.push({
        mission: 'Spray',
        inputId: 'inv-spray-rate',
        value: sprayRateInput,
        current: currentRates.Spray,
      });
    }
    if (missionsOnInvoice.has('Spread')) {
      rows.push({
        mission: 'Spread',
        inputId: 'inv-spread-rate',
        value: spreadRateInput,
        current: currentRates.Spread,
      });
    }
    if (missionsOnInvoice.has('Scout')) {
      rows.push({
        mission: 'Scout',
        inputId: 'inv-scout-rate',
        value: scoutRateInput,
        current: currentRates.Scout,
      });
    }
    return rows;
  }, [missionsOnInvoice, sprayRateInput, spreadRateInput, scoutRateInput, currentRates]);

  useEffect(() => {
    if (organizations.length && !organizationId) {
      setOrganizationId(String(organizations[0].id));
    }
  }, [organizations, organizationId]);

  useEffect(() => {
    if (taxTypes.length && selectedTaxIds.length === 0) {
      setSelectedTaxIds(taxTypes.map((t) => Number(t.id)));
    }
  }, [taxTypes, selectedTaxIds.length]);

  /**
   * Default fuel type = Petrol Octane 92.
   * Only fill price from current Fuel Prices master when this month has no saved/history price.
   */
  useEffect(() => {
    if (!open || !fuelCategories.length) return;

    const defaultCat = findDefaultFuelCategory(fuelCategories);
    if (!defaultCat) return;

    if (!selectedFuelCategoryId) {
      setSelectedFuelCategoryId(String(defaultCat.id));
    }

    const hasHistory =
      fuelPriceSource === 'monthly_table' || fuelPriceSource === 'invoice_history';
    if (hasHistory) {
      fuelDefaultsAppliedRef.current = true;
      return;
    }

    if (!fuelDefaultsAppliedRef.current && monthlyFuelPrice === '') {
      const cat =
        (selectedFuelCategoryId
          ? fuelCategories.find((c) => String(c.id) === String(selectedFuelCategoryId))
          : null) || defaultCat;
      const price = fuelCategoryPrice(cat);
      if (price != null) {
        setMonthlyFuelPrice(String(price));
        setFuelPriceSource('fuel_master');
        fuelDefaultsAppliedRef.current = true;
      }
    } else if (monthlyFuelPrice !== '') {
      fuelDefaultsAppliedRef.current = true;
    }
  }, [open, fuelCategories, selectedFuelCategoryId, monthlyFuelPrice, fuelPriceSource]);

  const fuelBasePrice = draft?.fuel_price_config?.base_fuel_price ?? BASE_FUEL_PRICE;
  const fuelLitersPerHa = draft?.fuel_price_config?.liters_per_ha ?? FUEL_LITERS_PER_HA;
  const selectedFuelCategory =
    fuelCategories.find((c) => String(c.id) === String(selectedFuelCategoryId)) || null;
  const fuelRatePreview = useMemo(() => {
    const price = Number(monthlyFuelPrice);
    if (!Number.isFinite(price)) return null;
    return fuelSurchargeRatePerHa(price, fuelBasePrice, fuelLitersPerHa);
  }, [monthlyFuelPrice, fuelBasePrice, fuelLitersPerHa]);

  const displayDraft = useMemo(() => {
    if (!draft) return null;
    const fuelPrice = Number(monthlyFuelPrice);
    return applyFuelSurchargeToDraft(draft, {
      enabled: includeFuelSurcharge && Number.isFinite(fuelPrice),
      fuelPrice,
      baseFuelPrice: fuelBasePrice,
      litersPerHa: fuelLitersPerHa,
    });
  }, [draft, includeFuelSurcharge, monthlyFuelPrice, fuelBasePrice, fuelLitersPerHa]);

  const preview = useMemo(() => {
    if (!displayDraft) return null;
    const subtotal = displayDraft.subtotal || 0;
    return computePreviewTaxes(subtotal, taxTypes, selectedTaxIds);
  }, [displayDraft, taxTypes, selectedTaxIds]);

  const prepaid = Number(draft?.prepaid_applied || 0);
  const systemPriorCredits = Array.isArray(draft?.prior_credits)
    ? draft.prior_credits.filter((c) => c && c.id != null && Number(c.id) > 0)
    : [];
  const hasSystemPriorCredit = systemPriorCredits.length > 0;
  const systemPriorCredit = Number(draft?.prior_credit_applied || 0);
  const manualPriorCreditValue = Number(manualPriorCredit);
  const effectiveManualPrior =
    isPre &&
    !hasSystemPriorCredit &&
    Number.isFinite(manualPriorCreditValue) &&
    manualPriorCreditValue > 0
      ? Math.round(manualPriorCreditValue * 100) / 100
      : 0;
  const priorCredit = hasSystemPriorCredit
    ? systemPriorCredit
    : isPre
      ? effectiveManualPrior
      : systemPriorCredit;
  const coverage = Math.round((prepaid + priorCredit) * 100) / 100;
  const isCreditNote =
    isFinal &&
    (draft?.document_kind === 'credit_note' || String(draft?.invoice_type || '') === 'credit_note');
  const differenceCreditNote = isCreditNote && draft?.credit_note_basis === 'billed_minus_completed';
  const previewNet = differenceCreditNote
    ? preview?.total
    : preview && coverage > 0
      ? Math.round((preview.total - coverage) * 100) / 100
      : preview?.total;
  const m2MonthLabel = formatMonthLabel(draft?.m2_period_start);

  /** Credit note only: what the pre-invoice charged vs actual work, split into services / fuel / taxes. */
  const creditBreakdown = (() => {
    const pre = draft?.linked_pre_invoice;
    if (!isCreditNote || !preview || !displayDraft || !pre || pre.subtotal == null) return null;
    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const fuelPrice = Number(monthlyFuelPrice);
    const completedDraft = applyFuelSurchargeToDraft(
      {
        line_items: Array.isArray(draft?.completed_line_items)
          ? draft.completed_line_items
          : Array.isArray(draft?.line_items)
            ? draft.line_items
            : [],
        subtotal: 0,
      },
      {
        enabled: includeFuelSurcharge && Number.isFinite(fuelPrice),
        fuelPrice,
        baseFuelPrice: fuelBasePrice,
        litersPerHa: fuelLitersPerHa,
      }
    );
    const completedPreview = computePreviewTaxes(
      completedDraft?.subtotal || 0,
      taxTypes,
      selectedTaxIds
    );
    const actualFuel = r2(
      (completedDraft?.line_items || [])
        .filter((li) => li && li.line_type === 'fuel_surcharge')
        .reduce((s, li) => s + (Number(li.amount) || 0), 0)
    );
    const actualServices = r2((completedDraft?.subtotal || 0) - actualFuel);
    const preFuel = r2(pre.fuel_amount);
    const preServices = r2((Number(pre.subtotal) || 0) - preFuel);

    const rows = [
      { key: 'services', label: 'Services (Ha)', pre: preServices, actual: actualServices },
      { key: 'fuel', label: 'Fuel surcharge', pre: preFuel, actual: actualFuel },
    ];

    const actualTaxById = new Map(
      (completedPreview.tax_lines || []).map((t) => [String(t.tax_type_id), t])
    );
    const seen = new Set();
    (pre.tax_lines || []).forEach((t) => {
      const id = String(t.tax_type_id);
      seen.add(id);
      rows.push({
        key: `tax-${id}`,
        label: t.tax_name || 'Tax',
        pre: r2(t.tax_amount),
        actual: r2(actualTaxById.get(id)?.tax_amount),
        isTax: true,
      });
    });
    (completedPreview.tax_lines || []).forEach((t) => {
      const id = String(t.tax_type_id);
      if (seen.has(id)) return;
      rows.push({ key: `tax-${id}`, label: t.tax_name || 'Tax', pre: 0, actual: r2(t.tax_amount), isTax: true });
    });

    const withReturned = rows.map((row) => ({ ...row, returned: r2(row.pre - row.actual) }));
    const componentsReturned = r2(withReturned.reduce((s, row) => s + row.returned, 0));
    const creditAmount = differenceCreditNote
      ? r2(preview.total || 0)
      : r2(Math.abs(previewNet || 0));
    const other = r2(creditAmount - componentsReturned);
    return {
      rows: withReturned,
      preTotal: r2(pre.total),
      actualTotal: r2(completedPreview.total),
      other,
      creditAmount,
    };
  })();

  const handleFuelCategoryChange = (e) => {
    const id = e.target.value;
    setSelectedFuelCategoryId(id);
    const cat = fuelCategories.find((c) => String(c.id) === String(id));
    const price = fuelCategoryPrice(cat);
    if (price != null) {
      setMonthlyFuelPrice(String(price));
      setFuelPriceSource('fuel_master');
      fuelDefaultsAppliedRef.current = true;
    }
  };

  const handleFuelPriceChange = (e) => {
    const raw = e.target.value;
    setMonthlyFuelPrice(raw);
    if (raw !== '') setFuelPriceSource('manual');
  };

  const handleFuelSurchargeToggle = (checked) => {
    setIncludeFuelSurcharge(checked);
    if (!checked) return;
    if (monthlyFuelPrice !== '') return;
    const cat =
      selectedFuelCategory || findDefaultFuelCategory(fuelCategories);
    const price = fuelCategoryPrice(cat);
    if (price != null) {
      setMonthlyFuelPrice(String(price));
      setFuelPriceSource('fuel_master');
      fuelDefaultsAppliedRef.current = true;
    }
  };

  const fuelPriceHint = useMemo(() => {
    const monthLabel = billingMonth ? billingMonth.slice(0, 7) : 'this month';
    if (fuelPriceSource === 'monthly_table') {
      return `Previous billing price saved for ${monthLabel} — edit if needed; creating the invoice updates it.`;
    }
    if (fuelPriceSource === 'invoice_history') {
      return fuelSourceInvoiceNo
        ? `Previous price from invoice #${fuelSourceInvoiceNo} (${monthLabel}) — editable.`
        : `Previous price from an invoice in ${monthLabel} — editable.`;
    }
    if (fuelPriceSource === 'manual') {
      return `Custom price for ${monthLabel} — saved when you create the invoice.`;
    }
    if (fuelPriceSource === 'fuel_master') {
      return `No saved price for ${monthLabel} yet — using current Fuel Prices (editable).`;
    }
    return `Enter the LKR/L price for ${monthLabel} (editable).`;
  }, [fuelPriceSource, fuelSourceInvoiceNo, billingMonth]);

  // Email recipients: select / clear a whole group (plantation or one estate) or everyone at once
  const setPlantationContactsAll = (checked) => {
    setSelectedPlantationContactIds(
      checked ? (emailRecipients?.plantationContacts || []).map((c) => c.id) : []
    );
  };
  const setEstateContactsAll = (est, checked) => {
    setSelectedEstateContactIds((prev) => ({
      ...prev,
      [est.estateId]: checked ? (est.contacts || []).map((c) => c.id) : [],
    }));
  };
  const setEveryoneContacts = (checked) => {
    setPlantationContactsAll(checked);
    setSelectedEstateContactIds(
      Object.fromEntries(
        (emailRecipients?.estates || []).map((est) => [
          est.estateId,
          checked ? (est.contacts || []).map((c) => c.id) : [],
        ])
      )
    );
  };
  const allContactCount =
    (emailRecipients?.plantationContacts || []).length +
    (emailRecipients?.estates || []).reduce((s, est) => s + (est.contacts || []).length, 0);
  const allSelectedContactCount =
    (emailRecipients?.plantationContacts || []).filter((c) =>
      selectedPlantationContactIds.includes(c.id)
    ).length +
    (emailRecipients?.estates || []).reduce(
      (s, est) =>
        s +
        (est.contacts || []).filter((c) =>
          (selectedEstateContactIds[est.estateId] || []).includes(c.id)
        ).length,
      0
    );

  const toggleTax = (id) => {
    setSelectedTaxIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreate = async () => {
    if (draft?.active_conflict || draft?.can_create === false) {
      const no = draft?.active_conflict?.invoice_no;
      toast.error(
        no
          ? `Invoice #${no} is already active. Void it under Invoices & Payments first.`
          : 'An active invoice already exists for these estates/period.'
      );
      return;
    }
    if (!organizationId) {
      toast.error('Select an organization');
      return;
    }
    const allowZeroSprayCredit =
      isCreditNote && coverage > 0.009 && !(displayDraft?.line_items?.length);
    if (!displayDraft?.line_items?.length && !allowZeroSprayCredit) {
      toast.error('No billable lines (check spray/spread rates and billing Ha)');
      return;
    }
    if (!draft?.plantation?.plantation_code) {
      toast.error('Set plantation code under Corporate Customer before creating invoices');
      return;
    }
    if (!selectedTaxIds.length) {
      toast.error('Select at least one tax');
      return;
    }
    if (includeFuelSurcharge) {
      const price = Number(monthlyFuelPrice);
      if (!Number.isFinite(price) || price < 0) {
        toast.error('Enter a valid fuel price (LKR / L) for the surcharge');
        return;
      }
    }
    if (isPre && !hasSystemPriorCredit && manualPriorCredit !== '') {
      const manual = Number(manualPriorCredit);
      if (!Number.isFinite(manual) || manual < 0) {
        toast.error(`Enter a valid ${m2MonthLabel || 'prior month'} credit note amount (0 or more)`);
        return;
      }
    }

    try {
      const created = await createInvoice({
        invoice_no: invoiceNo,
        invoice_date: invoiceDate,
        due_date: dueDate,
        plantation_id: plantationId,
        organization_id: Number(organizationId),
        period_start: startDate,
        period_end: endDate,
        estates: estateIds,
        selected_tax_ids: selectedTaxIds,
        line_items: Array.isArray(displayDraft.line_items) ? displayDraft.line_items : [],
        invoice_type: isPre ? 'pre' : isCreditNote ? 'credit_note' : 'post',
        ha_per_plan: isPre ? Number(localHaPerPlan) || 15 : undefined,
        plan_count: isPre ? draft?.plan_count : undefined,
        estimated_ha: isPre ? draft?.estimated_ha : undefined,
        linked_pre_invoice_id:
          draft?.linked_pre_invoice?.id || linkedPreInvoiceId || undefined,
        prepaid_applied: draft?.prepaid_applied != null ? Number(draft.prepaid_applied) : undefined,
        manual_prior_credit:
          isPre && !hasSystemPriorCredit ? effectiveManualPrior || 0 : undefined,
        fuel_surcharge: includeFuelSurcharge
          ? {
              billing_month: billingMonth,
              fuel_price: Number(monthlyFuelPrice),
            }
          : null,
      }).unwrap();

      toast.success(
        isPre
          ? 'Pre-invoice created'
          : isCreditNote
            ? 'Credit note created'
            : hasPreCoverage
              ? 'Settlement invoice created (balance)'
              : 'Settlement invoice created (full)'
      );

      if (sendEmail) {
        const plantationWantsAttach =
          plantationAttach.invoice || ((isFinal || isCreditNote) && plantationAttach.workSummary);
        const estateWantsAny = Object.entries(selectedEstateContactIds).some(([eid, ids]) => {
          if (!(ids || []).length) return false;
          const a = estateAttach[eid] || {};
          return Boolean(a.statement || ((isFinal || isCreditNote) && a.workSummary));
        });
        const hasAny =
          (selectedPlantationContactIds.length > 0 && plantationWantsAttach) || estateWantsAny;
        if (!hasAny) {
          toast.warn('No bill recipients / attachments selected — email skipped');
        } else {
          try {
            const emailResult = await sendInvoiceEmail({
              invoiceId: created.id,
              plantationContactIds: plantationWantsAttach ? selectedPlantationContactIds : [],
              estateContactIds: selectedEstateContactIds,
              plantationAttachments: {
                invoice: Boolean(plantationAttach.invoice),
                workSummary: Boolean(isFinal || isCreditNote) && Boolean(plantationAttach.workSummary),
              },
              estateAttachments: Object.fromEntries(
                Object.keys(selectedEstateContactIds).map((eid) => {
                  const a = estateAttach[eid] || {};
                  return [
                    eid,
                    {
                      statement: Boolean(a.statement),
                      workSummary:
                        Boolean(isFinal || isCreditNote) && Boolean(a.workSummary),
                    },
                  ];
                })
              ),
            }).unwrap();
            if (emailResult?.skipped) {
              toast.warn(emailResult.warning || 'Email skipped');
            } else if (emailResult?.failed > 0) {
              toast.warn(
                `Emailed ${emailResult.sent || 0}; ${emailResult.failed} failed — retry from Emails tab`
              );
            } else {
              toast.success(`Emailed ${emailResult?.sent || 0} recipient(s)`);
            }
          } catch (mailErr) {
            toast.warn(
              mailErr?.data?.message ||
                mailErr?.message ||
                'Invoice saved but email send failed — retry from Emails tab'
            );
          }
        }
      }

      const full = await loadInvoice(created.id).unwrap();
      onCreated?.(full);
      onClose();
    } catch (err) {
      const body = err?.data?.data || err?.data || {};
      const conflictNo = body?.conflict?.invoice_no || err?.data?.conflict?.invoice_no;
      const msg =
        body?.message ||
        err?.data?.message ||
        err?.message ||
        'Failed to save invoice';
      toast.error(
        conflictNo
          ? `${msg} Open Invoices & Payments and void #${conflictNo} first.`
          : msg,
        { autoClose: 8000 }
      );
    }
  };

  if (!open) return null;

  const hasPreCoverage = coverage > 0.009;
  const title = isPre
    ? 'Create Pre-Invoice (Advance)'
    : isCreditNote
      ? 'Create Credit Note'
      : hasPreCoverage
        ? 'Create Settlement Invoice (balance)'
        : 'Create Settlement Invoice (full)';

  const activeConflict = draft?.active_conflict || null;
  const createBlocked = Boolean(activeConflict) || draft?.can_create === false;

  return (
    <div
      className="plantation-invoice-modal-overlay"
      role="presentation"
      onClick={() => {
        if (overlayReady) onCloseRef.current?.();
      }}
    >
      <div
        className={`plantation-invoice-modal plantation-invoice-modal--wide${
          isPre ? ' plantation-invoice-modal--pre' : ''
        }`}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="plantation-invoice-modal-header">
          <div>
            <h3 style={{ margin: 0 }}>{title}</h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
              {draft?.plantation?.bill_to_name
                ? `${draft.plantation.bill_to_name} (${plantationName})`
                : plantationName}{' '}
              · {startDate} to {endDate}
            </p>
            {draft?.plantation?.bill_to_name ? (
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#92400e', fontWeight: 600 }}>
                Invoiced per estate · Bill To: {draft.plantation.bill_to_name}
              </p>
            ) : null}
            {draft?.plantation?.estate_selection_error ? (
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#b91c1c', fontWeight: 600 }}>
                {draft.plantation.estate_selection_error}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="plantation-invoice-modal-close"
            onClick={() => onCloseRef.current?.()}
            aria-label="Close"
          >
            ×
          </button>
        </header>

        <div className="plantation-invoice-modal-body">
          {draftLoading && !draft ? (
            <p>Loading invoice data…</p>
          ) : loadError && !draft ? (
            <div className="inv-callout inv-callout--warn" style={{ marginBottom: 0 }}>
              <div className="inv-callout-body">
                <strong>Could not load draft</strong>
                <p>{loadError}</p>
              </div>
            </div>
          ) : !draft ? (
            <p>Loading invoice data…</p>
          ) : (
            <>
              {createBlocked ? (
                <div className="inv-callout inv-callout--warn" style={{ marginBottom: 14 }}>
                  <div className="inv-callout-body">
                    <strong>Cannot create - active document exists</strong>
                    <p>
                      {activeConflict?.invoice_no
                        ? `Invoice #${activeConflict.invoice_no} (${activeConflict.invoice_type || 'final'}) already covers these estates for this period. Void it under Invoices & Payments, then try again.`
                        : 'An active final invoice or credit note already exists for these estates/period. Void it first.'}
                    </p>
                  </div>
                </div>
              ) : null}

              {isPre ? (
                <div className="pre-invoice-basis-row">
                  <div className="pre-invoice-basis-field">
                    <label htmlFor="inv-plan-count">Monthly plans</label>
                    <input
                      id="inv-plan-count"
                      className="plantation-invoice-input-readonly"
                      value={draft.plan_count ?? 0}
                      readOnly
                    />
                  </div>
                  <div className="pre-invoice-basis-field pre-invoice-basis-field--ha">
                    <label htmlFor="inv-ha-per-plan">Ha per plan</label>
                    <input
                      id="inv-ha-per-plan"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={localHaPerPlan}
                      onChange={(e) => setLocalHaPerPlan(e.target.value)}
                    />
                  </div>
                  <div className="pre-invoice-basis-field pre-invoice-basis-field--action">
                    <label className="pre-invoice-basis-spacer" aria-hidden>
                      &nbsp;
                    </label>
                    <button
                      type="button"
                      className="plantation-invoice-btn plantation-invoice-btn-secondary"
                      onClick={() => void reloadPreDraft()}
                      disabled={draftLoading}
                    >
                      Recalculate
                    </button>
                  </div>
                  <div className="pre-invoice-basis-field">
                    <label htmlFor="inv-est-ha">Estimated Ha</label>
                    <input
                      id="inv-est-ha"
                      className="plantation-invoice-input-readonly"
                      value={formatMoney(draft.estimated_ha)}
                      readOnly
                    />
                  </div>
                </div>
              ) : null}

              {isPre && hasSystemPriorCredit ? (
                <div className="inv-callout inv-callout--final" style={{ marginBottom: 14 }}>
                  <div className="inv-callout-body">
                    <strong>{m2MonthLabel} credit note found</strong>
                    <p>
                      System credit LKR {formatMoney(systemPriorCredit)}
                      {systemPriorCredits.length
                        ? ` — ${systemPriorCredits
                            .map((c) => c.invoice_no)
                            .filter(Boolean)
                            .join(', ')}`
                        : ''}{' '}
                      will reduce this pre-invoice balance (2 months earlier).
                    </p>
                  </div>
                </div>
              ) : null}

              {isFinal &&
              (draft.reconciliation || draft.linked_pre_invoice || priorCredit > 0) ? (
                <div
                  className={`inv-callout ${isCreditNote ? 'inv-callout--credit' : 'inv-callout--final'}`}
                  style={{ marginBottom: 14 }}
                >
                  <div className="inv-callout-body">
                    <strong>
                      {isCreditNote
                        ? differenceCreditNote
                          ? 'Credit note, estate by estate: billed Ha minus completed Ha. Over-covered estates are shown as a minus so the total credit is clear.'
                          : 'Credit note (coverage exceeds sprayed work — not a tax invoice)'
                        : 'Advance / credit reconciliation'}
                    </strong>
                    {priorCredit > 0 ? (
                      <p>
                        {m2MonthLabel} credit already applied on the pre-invoice: LKR{' '}
                        {formatMoney(priorCredit)}
                        {Array.isArray(draft.prior_credits) && draft.prior_credits.length
                          ? ` (${draft.prior_credits
                              .map((c) => c.invoice_no)
                              .filter(Boolean)
                              .join(', ')})`
                          : ''}
                        . Carried into this final document; not applied again.
                      </p>
                    ) : null}
                    {draft.reconciliation?.guidance ? (
                      <p>{draft.reconciliation.guidance}</p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="inv-create-layout">
              <div className="inv-create-layout__main">
              <div className="plantation-invoice-form-grid">
                <div>
                  <label htmlFor="inv-org">Organization</label>
                  <select
                    id="inv-org"
                    value={organizationId}
                    onChange={(e) => setOrganizationId(e.target.value)}
                  >
                    {organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.org_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="inv-no">{isCreditNote ? 'Credit Note No' : 'Invoice No'}</label>
                  <input
                    id="inv-no"
                    className="plantation-invoice-input-readonly"
                    value={invoiceNo}
                    readOnly
                    aria-readonly="true"
                    title={
                      isCreditNote
                        ? 'Credit notes use CN47, CN48, … (separate from settlement invoice numbers).'
                        : 'Format: YYMMM_CODE_#### (e.g. 26NOV_BTE_0001). Assigned on create.'
                    }
                  />
                </div>
                <div>
                  <label htmlFor="inv-date">Invoice Date</label>
                  <input
                    id="inv-date"
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="inv-due">Due Date</label>
                  <input id="inv-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
              </div>

              <div className="plantation-invoice-options-band plantation-invoice-options-band--rates-fuel">
                <div className="plantation-invoice-option-panel plantation-invoice-rates-taxes-panel">
                  {rateRows.length > 0 ? (
                    <>
                      <div className="plantation-invoice-option-panel-title">Rates (LKR / Ha)</div>
                      <div className="plantation-invoice-option-panel-body">
                        <div className="plantation-invoice-rates-table">
                          {rateRows.map((row) => {
                            const currentNum =
                              row.current != null && row.current !== '' ? Number(row.current) : null;
                            const canSwap =
                              Number.isFinite(currentNum) && String(row.value) !== String(currentNum);
                            return (
                              <div key={row.mission} className="plantation-invoice-rate-row">
                                <label htmlFor={row.inputId} className="plantation-invoice-rate-label">
                                  {row.mission}
                                </label>
                                <input
                                  id={row.inputId}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  className="plantation-invoice-fuel-price-input"
                                  value={row.value}
                                  onChange={(e) => handleMissionRateChange(row.mission, e.target.value)}
                                />
                                <div className="plantation-invoice-rate-current">
                                  <span>
                                    Current{' '}
                                    {Number.isFinite(currentNum) ? formatMoney(currentNum) : '—'}
                                  </span>
                                  <button
                                    type="button"
                                    className="plantation-invoice-rates-current-btn"
                                    disabled={!canSwap}
                                    onClick={() => swapToCurrentRate(row.mission)}
                                  >
                                    Use
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  ) : null}
                  <div
                    className={`plantation-invoice-option-panel-title${
                      rateRows.length > 0 ? ' plantation-invoice-option-panel-title--sub' : ''
                    }`}
                  >
                    Taxes
                  </div>
                  <div className="plantation-invoice-option-panel-body plantation-invoice-tax-list">
                    {taxTypes.map((t) => (
                      <label key={t.id}>
                        <input
                          type="checkbox"
                          checked={selectedTaxIds.includes(Number(t.id))}
                          onChange={() => toggleTax(Number(t.id))}
                        />
                        <span>
                          {t.tax_name} ({Number(t.rate_percent).toFixed(2)}%)
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="plantation-invoice-option-panel">
                  <label className="plantation-invoice-option-panel-title plantation-invoice-fuel-title-toggle">
                    <input
                      type="checkbox"
                      checked={includeFuelSurcharge}
                      onChange={(e) => handleFuelSurchargeToggle(e.target.checked)}
                    />
                    <span>Fuel surcharge</span>
                  </label>
                  <div className="plantation-invoice-option-panel-body">
                    {includeFuelSurcharge ? (
                      <div className="plantation-invoice-fuel-fields">
                        <div className="plantation-invoice-fuel-price-row">
                          <label htmlFor="inv-fuel-type" className="plantation-invoice-fuel-price-label">
                            Fuel type
                          </label>
                          <select
                            id="inv-fuel-type"
                            className="plantation-invoice-fuel-type-select"
                            value={selectedFuelCategoryId}
                            onChange={handleFuelCategoryChange}
                          >
                            {!fuelCategories.length ? (
                              <option value="">No fuel prices in DB</option>
                            ) : null}
                            {fuelCategories.map((cat) => (
                              <option key={cat.id} value={String(cat.id)}>
                                {cat.category}
                                {cat.unit_price != null && cat.unit_price !== ''
                                  ? ` — ${formatMoney(cat.unit_price)}`
                                  : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="plantation-invoice-fuel-price-row">
                          <label htmlFor="inv-fuel-month" className="plantation-invoice-fuel-price-label">
                            Price (LKR / L)
                            <span className="plantation-invoice-fuel-month">
                              {' '}
                              · {billingMonth ? billingMonth.slice(0, 7) : 'month'}
                            </span>
                          </label>
                          <input
                            id="inv-fuel-month"
                            type="number"
                            min="0"
                            step="0.01"
                            className="plantation-invoice-fuel-price-input"
                            value={monthlyFuelPrice}
                            onChange={handleFuelPriceChange}
                            placeholder="e.g. 311"
                            title={fuelPriceHint}
                          />
                        </div>
                        <p className="plantation-invoice-fuel-hint plantation-invoice-fuel-hint--source">
                          {fuelPriceHint}
                        </p>
                        <p className="plantation-invoice-fuel-hint">
                          <strong>1 Ha needs {fuelLitersPerHa} L</strong>
                          {' · '}
                          Rate/Ha = (price − {formatMoney(fuelBasePrice)}) × {fuelLitersPerHa}
                          {fuelRatePreview != null ? (
                            <>
                              {' = '}
                              <strong>{formatMoney(fuelRatePreview)}</strong>
                            </>
                          ) : null}
                        </p>
                        <p className="plantation-invoice-panel-muted" style={{ marginTop: 6 }}>
                          Price is taken from Fuel Prices (fuel type). It cannot be edited on the invoice.
                        </p>
                      </div>
                    ) : (
                      <p className="plantation-invoice-panel-muted">
                        Uses Fuel Prices (default Petrol Octane 92). 1 Ha = {fuelLitersPerHa} L.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {preview ? (
                <div className="plantation-invoice-totals inv-create-totals inv-create-totals--main">
                  <div className="inv-create-side-title">Summary</div>
                  <div className="inv-create-totals__rows">
                    <div>
                      <span>Subtotal</span>
                      <span>{formatMoney(displayDraft.subtotal)}</span>
                    </div>
                    <div>
                      <span>Tax</span>
                      <span>{formatMoney(preview.tax_total)}</span>
                    </div>
                    <div>
                      <span>Total</span>
                      <span>LKR {formatMoney(preview.total)}</span>
                    </div>
                    {isCreditNote ? (
                      <>
                      <div className="balance">
                        <span>Total credit</span>
                        <span>LKR {formatMoney(differenceCreditNote ? preview.total || 0 : Math.abs(previewNet || 0))}</span>
                      </div>
                        {creditBreakdown ? (
                          <div className="inv-credit-breakdown">
                            <div className="inv-credit-breakdown__title">
                              Credit breakdown — billed minus completed
                            </div>
                            <table className="inv-credit-breakdown__table">
                              <thead>
                                <tr>
                                  <th />
                                  <th className="num">Pre-invoice</th>
                                  <th className="num">Actual</th>
                                  <th className="num">Returned</th>
                                </tr>
                              </thead>
                              <tbody>
                                {creditBreakdown.rows.map((row) => (
                                  <tr key={row.key}>
                                    <td>{row.label}</td>
                                    <td className="num">{formatMoney(row.pre)}</td>
                                    <td className="num">{formatMoney(row.actual)}</td>
                                    <td className="num inv-credit-breakdown__ret">
                                      {formatMoney(row.returned)}
                                    </td>
                                  </tr>
                                ))}
                                {Math.abs(creditBreakdown.other) > 0.009 ? (
                                  <tr>
                                    <td colSpan={3}>Other adjustments (payments / prior credit)</td>
                                    <td className="num inv-credit-breakdown__ret">
                                      {formatMoney(creditBreakdown.other)}
                                    </td>
                                  </tr>
                                ) : null}
                              </tbody>
                              <tfoot>
                                <tr>
                                  <td>Full total</td>
                                  <td className="num">{formatMoney(creditBreakdown.preTotal)}</td>
                                  <td className="num">{formatMoney(creditBreakdown.actualTotal)}</td>
                                  <td className="num inv-credit-breakdown__ret">
                                    {formatMoney(creditBreakdown.creditAmount)}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        ) : null}
                      </>
                    ) : coverage > 0 ? (
                      <>
                        {prepaid > 0 ? (
                          <div>
                            <span>
                              Pre-invoice billed
                              {draft?.linked_pre_invoice?.invoice_no
                                ? ` (#${draft.linked_pre_invoice.invoice_no})`
                                : ''}
                            </span>
                            <span>− {formatMoney(prepaid)}</span>
                          </div>
                        ) : null}
                        {priorCredit > 0 ? (
                          <div>
                            <span>
                              {isPre
                                ? `${m2MonthLabel} credit note`
                                : `${m2MonthLabel} credit on pre`}
                            </span>
                            <span>− {formatMoney(priorCredit)}</span>
                          </div>
                        ) : null}
                        <div className="balance">
                          <span>Settlement balance due</span>
                          <span>LKR {formatMoney(Math.abs(previewNet || 0))}</span>
                        </div>
                      </>
                    ) : (
                      <div className="balance">
                        <span>Balance due (full — no pre-invoice)</span>
                        <span>LKR {formatMoney(preview.total)}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
              </div>

              <aside className="inv-create-layout__side">
              {!createBlocked && !loadError ? (
                <div className="inv-email-recipients">
                  <label className="inv-email-recipients__master">
                    <input
                      type="checkbox"
                      checked={sendEmail}
                      onChange={(e) => setSendEmail(e.target.checked)}
                    />
                    <span>
                      Email bill contacts after create
                      {isFinal || isCreditNote ? ' — pick PDFs per group below' : ''}
                    </span>
                  </label>
                  {sendEmail ? (
                    <SelectAllToggle
                      label="Select all contacts (plantation + all estates)"
                      total={allContactCount}
                      selected={allSelectedContactCount}
                      onChange={setEveryoneContacts}
                    />
                  ) : null}
                  {sendEmail ? (
                    <div className="inv-email-recipients__lists">
                      <div className="inv-email-recipients__group">
                        <div className="inv-email-recipients__group-head">
                          <strong title={plantationName || 'Plantation'}>
                            {plantationName || 'Plantation'}
                          </strong>
                          <span className="inv-email-recipients__group-badge">Plantation</span>
                        </div>
                        <div className="inv-email-attach-opts">
                          <label>
                            <input
                              type="checkbox"
                              checked={plantationAttach.invoice}
                              onChange={(e) =>
                                setPlantationAttach((prev) => ({
                                  ...prev,
                                  invoice: e.target.checked,
                                }))
                              }
                            />
                            <span>Invoice PDF</span>
                          </label>
                          {isFinal || isCreditNote ? (
                            <label>
                              <input
                                type="checkbox"
                                checked={plantationAttach.workSummary}
                                onChange={(e) =>
                                  setPlantationAttach((prev) => ({
                                    ...prev,
                                    workSummary: e.target.checked,
                                  }))
                                }
                              />
                              <span>Work summary</span>
                            </label>
                          ) : null}
                        </div>
                        {!plantationAttach.invoice &&
                        !(isFinal || isCreditNote ? plantationAttach.workSummary : false) ? (
                          <p className="inv-email-recipients__empty">
                            No attachments — plantation will not be emailed
                          </p>
                        ) : null}
                        {(emailRecipients?.plantationContacts || []).length === 0 ? (
                          <p className="inv-email-recipients__empty">
                            No bill-enabled plantation contacts
                          </p>
                        ) : (
                          <>
                          <SelectAllToggle
                            total={(emailRecipients.plantationContacts || []).length}
                            selected={
                              (emailRecipients.plantationContacts || []).filter((c) =>
                                selectedPlantationContactIds.includes(c.id)
                              ).length
                            }
                            onChange={setPlantationContactsAll}
                          />
                          <ul className="inv-email-recipients__ul">
                            {(emailRecipients.plantationContacts || []).map((c) => (
                              <li key={`p-${c.id}`}>
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={selectedPlantationContactIds.includes(c.id)}
                                    onChange={(e) => {
                                      setSelectedPlantationContactIds((prev) =>
                                        e.target.checked
                                          ? [...prev, c.id]
                                          : prev.filter((id) => id !== c.id)
                                      );
                                    }}
                                  />
                                  <span>
                                    {[c.fullName, c.position, c.email].filter(Boolean).join(' · ')}
                                  </span>
                                </label>
                              </li>
                            ))}
                          </ul>
                          </>
                        )}
                      </div>
                      {(emailRecipients?.estates || []).map((est) => {
                        const attach = estateAttach[est.estateId] || {
                          statement: true,
                          workSummary: true,
                        };
                        const estateAttachNone =
                          !attach.statement &&
                          !(isFinal || isCreditNote ? attach.workSummary : false);
                        return (
                          <div key={est.estateId} className="inv-email-recipients__group">
                            <div className="inv-email-recipients__group-head">
                              <strong title={est.estateName}>{est.estateName}</strong>
                              <span className="inv-email-recipients__group-badge">Estate</span>
                            </div>
                            <div className="inv-email-attach-opts">
                              <label>
                                <input
                                  type="checkbox"
                                  checked={Boolean(attach.statement)}
                                  onChange={(e) =>
                                    setEstateAttach((prev) => ({
                                      ...prev,
                                      [est.estateId]: {
                                        ...(prev[est.estateId] || {}),
                                        statement: e.target.checked,
                                      },
                                    }))
                                  }
                                />
                                <span>Statement</span>
                              </label>
                              {isFinal || isCreditNote ? (
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(attach.workSummary)}
                                    onChange={(e) =>
                                      setEstateAttach((prev) => ({
                                        ...prev,
                                        [est.estateId]: {
                                          ...(prev[est.estateId] || {}),
                                          workSummary: e.target.checked,
                                        },
                                      }))
                                    }
                                  />
                                  <span>Work summary</span>
                                </label>
                              ) : null}
                            </div>
                            {estateAttachNone ? (
                              <p className="inv-email-recipients__empty">
                                No attachments — this estate will not be emailed
                              </p>
                            ) : null}
                            {(est.contacts || []).length === 0 ? (
                              <p className="inv-email-recipients__empty">
                                No bill-enabled estate contacts
                              </p>
                            ) : (
                              <>
                              <SelectAllToggle
                                total={(est.contacts || []).length}
                                selected={
                                  (est.contacts || []).filter((c) =>
                                    (selectedEstateContactIds[est.estateId] || []).includes(c.id)
                                  ).length
                                }
                                onChange={(checked) => setEstateContactsAll(est, checked)}
                              />
                              <ul className="inv-email-recipients__ul">
                                {(est.contacts || []).map((c) => (
                                  <li key={`e-${est.estateId}-${c.id}`}>
                                    <label>
                                      <input
                                        type="checkbox"
                                        checked={(
                                          selectedEstateContactIds[est.estateId] || []
                                        ).includes(c.id)}
                                        onChange={(e) => {
                                          setSelectedEstateContactIds((prev) => {
                                            const cur = prev[est.estateId] || [];
                                            const next = e.target.checked
                                              ? [...cur, c.id]
                                              : cur.filter((id) => id !== c.id);
                                            return { ...prev, [est.estateId]: next };
                                          });
                                        }}
                                      />
                                      <span>
                                        {[c.fullName, c.position, c.email]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </span>
                                    </label>
                                  </li>
                                ))}
                              </ul>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {sendEmail ? (
                    <p className="inv-email-recipients__hint">
                      Choose people and which PDFs to attach. Untick both attachments for an estate to
                      skip it. Does not change master bill contacts.
                    </p>
                  ) : null}
                </div>
              ) : null}
              </aside>
              </div>

              {!displayDraft?.line_items?.length ? (
                <p style={{ color: isCreditNote && coverage > 0 ? '#9a3412' : '#b45309' }}>
                  {isCreditNote && coverage > 0
                    ? 'No sprayed work this period — line items stay empty. Sending creates a Credit Note for the full prepaid / prior credit (not a tax invoice).'
                    : 'No invoice lines. Ensure plantation has spray/spread rates in Corporate Customers and billing Ha > 0 for selected estates.'}
                </p>
              ) : (
                <div className="inv-create-table-wrap">
                  <table
                    className={`plantation-invoice-preview-table ${
                      isPre ? 'plantation-invoice-preview-table--pre' : 'plantation-invoice-preview-table--settle'
                    }`}
                  >
                    <thead>
                      <tr>
                        {isFinal ? <th>Date</th> : null}
                        <th>Activity</th>
                        <th>Description</th>
                        {isPre ? <th className="num">Plans</th> : null}
                        <th className="num">Ha</th>
                        <th className="num">Rate</th>
                        <th className="num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayDraft.line_items.map((row, idx) => {
                        const isFuel = row.line_type === 'fuel_surcharge';
                        return (
                          <tr
                            key={`${row.estate_id ?? 'e'}-${row.mission_type}-${row.line_type || 'line'}-${idx}`}
                            className={isFuel ? 'plantation-invoice-fuel-row' : ''}
                          >
                            {isFinal ? (
                              <td>
                                {row.date
                                  ? String(row.date)
                                      .slice(0, 10)
                                      .replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1')
                                  : invoiceDate
                                    ? String(invoiceDate).replace(
                                        /^(\d{4})-(\d{2})-(\d{2})$/,
                                        '$2/$3/$1'
                                      )
                                    : '—'}
                              </td>
                            ) : null}
                            <td>{row.activity}</td>
                            <td>
                              <small style={{ color: '#64748b' }}>{row.description}</small>
                            </td>
                            {isPre ? (
                              <td className="num">
                                {isFuel || !isBillableServiceLine(row)
                                  ? '—'
                                  : row.plan_count != null
                                    ? Number(row.plan_count)
                                    : '—'}
                              </td>
                            ) : null}
                            <td className="num">{formatMoney(row.qty)}</td>
                            <td className="num">{formatMoney(row.rate)}</td>
                            <td className="num">{formatMoney(row.amount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="plantation-invoice-preview-totals-row">
                        {isFinal ? <td /> : null}
                        <td>Total</td>
                        <td />
                        {isPre ? (
                          <td className="num">{sumInvoiceLinePlans(displayDraft.line_items)}</td>
                        ) : null}
                        <td className="num">{formatMoney(sumInvoiceLineHa(displayDraft.line_items))}</td>
                        <td />
                        <td className="num">{formatMoney(displayDraft.subtotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        <footer className="plantation-invoice-modal-footer">
          <button
            type="button"
            className="plantation-invoice-btn plantation-invoice-btn-secondary"
            onClick={() => onCloseRef.current?.()}
          >
            Cancel
          </button>
          <button
            type="button"
            className="plantation-invoice-btn plantation-invoice-btn-primary"
            disabled={
              saving ||
              sendingEmail ||
              draftLoading ||
              createBlocked ||
              Boolean(loadError) ||
              !draft?.plantation?.plantation_code ||
              (!(displayDraft?.line_items?.length) &&
                !(isCreditNote && coverage > 0.009))
            }
            onClick={handleCreate}
          >
            {saving || sendingEmail
              ? sendingEmail
                ? 'Creating & emailing…'
                : 'Creating…'
              : sendEmail
                ? isPre
                  ? 'Create & email pre-invoice'
                  : isCreditNote
                    ? 'Create & email credit note'
                    : hasPreCoverage
                      ? 'Create & email settlement'
                      : 'Create & email settlement'
                : isPre
                  ? 'Create pre-invoice'
                  : isCreditNote
                    ? 'Create credit note'
                    : hasPreCoverage
                      ? 'Create settlement (balance)'
                      : 'Create settlement (full)'}
          </button>
        </footer>
      </div>
    </div>
  );
}
