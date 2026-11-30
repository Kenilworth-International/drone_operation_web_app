const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function periodDescriptionSuffix(periodLabel) {
  return periodLabel ? `${periodLabel}(Hectare)` : '(Hectare)';
}

export function activityLabel(missionType, estateName = '') {
  const name = String(estateName || '').trim() || 'Estate';
  if (missionType === 'Spray') return `Service: Spraying - ${name}`;
  if (missionType === 'Spread') return `Service: Spreading - ${name}`;
  if (missionType === 'Scout') return `Service: Scouting - ${name}`;
  return `Service: ${missionType} - ${name}`;
}

export function summaryActivityLabel(missionType) {
  if (missionType === 'Spray') return 'Spraying-Plantation';
  if (missionType === 'Spread') return 'Spreading-Plantation';
  if (missionType === 'Scout') return 'Scouting-Plantation';
  return `${missionType}-Plantation`;
}

export function periodMonthName(periodLabelOrEnd) {
  const raw = String(periodLabelOrEnd || '').trim();
  const iso = raw.match(/^(\d{4})-(\d{2})/);
  if (iso) {
    const d = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, 1));
    return d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  }
  const fromLabel = raw.match(/Month of\s+([A-Za-z]+)/i);
  if (fromLabel) return fromLabel[1];
  return raw.split(/\s+/)[0] || '';
}

export function summaryDescription(missionType, periodLabelOrEnd) {
  const month = periodMonthName(periodLabelOrEnd);
  if (missionType === 'Spray') return `Drone Application -${month}`;
  if (missionType === 'Spread') return `Spreading Application -${month}`;
  if (missionType === 'Scout') return `Scouting Application -${month}`;
  if (missionType === 'FuelSurcharge') return `Fuel Surcharge -${month}`;
  return `${missionType} -${month}`;
}

function rateForMission(plantation, mission) {
  if (mission === 'Spread') return plantation?.spread_rate;
  if (mission === 'Scout') return plantation?.scout_rate;
  return plantation?.spray_rate;
}

/**
 * Build one invoice line per selected estate (and mission), from work-summary rows.
 * Matches backend billing rules using row.billingExtent already computed on the report.
 */
export function buildInvoiceLineItemsFromWorkSummary({
  rows,
  estateIds,
  estateMeta,
  plantation,
  periodLabel,
  missionFilter = 'all',
}) {
  if (!rows?.length || !estateIds?.length || !plantation) return [];

  const selectedIds = estateIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);
  const estateNameById = new Map(
    (estateMeta || []).map((e) => [Number(e.id), String(e.estate || '').trim()])
  );
  const totals = new Map();

  for (const row of rows) {
    const mission = row.missionType;
    if (mission !== 'Spray' && mission !== 'Spread' && mission !== 'Scout') continue;
    if (missionFilter !== 'all' && mission !== missionFilter) continue;
    const estateId = Number(row.estateId);
    if (!selectedIds.includes(estateId)) continue;
    const key = `${estateId}:${mission}`;
    totals.set(key, (totals.get(key) || 0) + (Number(row.billingExtent) || 0));
  }

  const description = periodDescriptionSuffix(periodLabel);

  const lineItems = [];
  for (const estateId of selectedIds) {
    const estateName = estateNameById.get(estateId) || '';
    for (const mission of ['Spray', 'Spread', 'Scout']) {
      const qty = round2(totals.get(`${estateId}:${mission}`) || 0);
      if (qty <= 0) continue;
      const rate = rateForMission(plantation, mission);
      if (rate == null) continue;
      const rateNum = Number(rate);
      if (!Number.isFinite(rateNum)) continue;
      lineItems.push({
        activity: activityLabel(mission, estateName),
        description,
        qty,
        rate: rateNum,
        amount: round2(qty * rateNum),
        sku: '',
        mission_type: mission,
        estate_id: estateId,
        estate_name: estateName,
      });
    }
  }

  return lineItems;
}

export function buildInvoiceLineItemsFromBillingByEstate({
  billingHaByEstate,
  plantation,
  periodLabel,
  missionFilter = 'all',
}) {
  if (!billingHaByEstate?.length || !plantation) return [];
  const description = periodDescriptionSuffix(periodLabel);
  const lineItems = [];

  for (const entry of billingHaByEstate) {
    const estateId = Number(entry.estate_id);
    const estateName = String(entry.estate_name || '').trim();
    for (const mission of ['Spray', 'Spread', 'Scout']) {
      if (missionFilter !== 'all' && mission !== missionFilter) continue;
      const qty = round2(entry[mission] || 0);
      if (qty <= 0) continue;
      const rate = rateForMission(plantation, mission);
      if (rate == null) continue;
      const rateNum = Number(rate);
      if (!Number.isFinite(rateNum)) continue;
      lineItems.push({
        activity: activityLabel(mission, estateName),
        description,
        qty,
        rate: rateNum,
        amount: round2(qty * rateNum),
        sku: '',
        mission_type: mission,
        estate_id: estateId,
        estate_name: estateName,
      });
    }
  }

  return lineItems;
}

/**
 * Apply edited spray/spread/scout rates onto service lines (not fuel surcharge).
 * Returns updated line_items + subtotal for invoice-only edits.
 */
export function applyMissionRatesToLineItems(lineItems, { sprayRate, spreadRate, scoutRate } = {}) {
  const next = (lineItems || []).map((line) => {
    if (!line || line.line_type === 'fuel_surcharge') return line;
    const mission = String(line.mission_type || '');
    let rate = Number(line.rate);
    if (mission === 'Spray' && sprayRate != null && sprayRate !== '') {
      rate = Number(sprayRate);
    } else if (mission === 'Spread' && spreadRate != null && spreadRate !== '') {
      rate = Number(spreadRate);
    } else if (mission === 'Scout' && scoutRate != null && scoutRate !== '') {
      rate = Number(scoutRate);
    }
    if (!Number.isFinite(rate)) return line;
    const qty = Number(line.qty) || 0;
    return { ...line, rate, amount: round2(qty * rate) };
  });
  const subtotal = round2(next.reduce((s, li) => s + (Number(li.amount) || 0), 0));
  return { line_items: next, subtotal };
}

/**
 * Final settlement / credit note: one summary line per mission (not estate-by-estate).
 */
export function buildSettlementSummaryLineItems({
  rows,
  estateIds,
  plantation,
  periodLabel,
  periodEnd,
  invoiceDate,
  missionFilter = 'all',
  billingHa,
}) {
  if (!plantation) return [];
  const selectedIds = (estateIds || [])
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0);
  const totals = { Spray: 0, Spread: 0, Scout: 0 };

  if (rows?.length && selectedIds.length) {
    for (const row of rows) {
      const mission = row.missionType;
      if (mission !== 'Spray' && mission !== 'Spread' && mission !== 'Scout') continue;
      if (missionFilter !== 'all' && mission !== missionFilter) continue;
      const estateId = Number(row.estateId);
      if (!selectedIds.includes(estateId)) continue;
      totals[mission] += Number(row.billingExtent) || 0;
    }
  } else if (billingHa) {
    totals.Spray = Number(billingHa.Spray) || 0;
    totals.Spread = Number(billingHa.Spread) || 0;
    totals.Scout = Number(billingHa.Scout) || 0;
  }

  const serviceDate = String(invoiceDate || periodEnd || '').slice(0, 10) || null;
  const monthSource = periodEnd || periodLabel;
  const lineItems = [];
  for (const mission of ['Spray', 'Spread', 'Scout']) {
    if (missionFilter !== 'all' && mission !== missionFilter) continue;
    const qty = round2(totals[mission] || 0);
    if (qty <= 0) continue;
    const rate = rateForMission(plantation, mission);
    if (rate == null) continue;
    const rateNum = Number(rate);
    if (!Number.isFinite(rateNum)) continue;
    lineItems.push({
      date: serviceDate,
      activity: summaryActivityLabel(mission),
      description: summaryDescription(mission, monthSource),
      qty,
      rate: rateNum,
      amount: round2(qty * rateNum),
      sku: '',
      mission_type: mission,
      line_style: 'summary',
      estate_id: null,
      estate_name: null,
    });
  }
  return lineItems;
}

/** Prefer work-summary / per-estate API data over merged single-line drafts. */
export function mergeDraftWithWorkSummaryLines(draft, options) {
  if (!draft) return draft;
  const periodLabel = draft.period_label;

  // Final settlement / credit note: keep plantation-level summary (sample table style).
  if (options?.summaryStyle || draft.document_style === 'settlement_summary') {
    const summaryLines = buildSettlementSummaryLineItems({
      rows: options.rows,
      estateIds: options.estateIds,
      plantation: options.plantation || draft.plantation,
      periodLabel,
      periodEnd: options.periodEnd || draft.period_end || options.endDate,
      invoiceDate: options.invoiceDate,
      missionFilter: options.missionFilter,
      billingHa: draft.billing_ha,
    });
    if (summaryLines.length) {
      const subtotal = round2(summaryLines.reduce((s, li) => s + (Number(li.amount) || 0), 0));
      return {
        ...draft,
        document_style: 'settlement_summary',
        line_items: summaryLines,
        subtotal,
      };
    }
    return { ...draft, document_style: 'settlement_summary' };
  }

  let clientLines = buildInvoiceLineItemsFromWorkSummary({
    ...options,
    periodLabel,
  });

  if (!clientLines.length && draft.billing_ha_by_estate?.length) {
    clientLines = buildInvoiceLineItemsFromBillingByEstate({
      billingHaByEstate: draft.billing_ha_by_estate,
      plantation: options.plantation || draft.plantation,
      periodLabel,
      missionFilter: options.missionFilter,
    });
  }

  const apiLineCount = draft.line_items?.length || 0;
  const shouldReplace =
    clientLines.length > 0 &&
    (clientLines.length > apiLineCount ||
      (options.estateIds?.length > 1 && apiLineCount <= 1));

  if (!shouldReplace) return draft;

  const subtotal = round2(clientLines.reduce((s, li) => s + (Number(li.amount) || 0), 0));
  return { ...draft, line_items: clientLines, subtotal };
}
