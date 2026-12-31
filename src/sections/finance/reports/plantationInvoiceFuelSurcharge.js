export const BASE_FUEL_PRICE = 300;
export const FUEL_LITERS_PER_HA = 5;

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** First day of month from invoice period end (YYYY-MM-01). */
export function billingMonthFromPeriodEnd(periodEnd) {
  const text = String(periodEnd || '').trim();
  const match = text.match(/^(\d{4})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-01`;
  const d = new Date(`${text}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

/** Rate per Ha: (monthly fuel price − base) × liters/Ha. Can be negative (discount). */
export function fuelSurchargeRatePerHa(
  fuelPrice,
  baseFuelPrice = BASE_FUEL_PRICE,
  litersPerHa = FUEL_LITERS_PER_HA
) {
  return round2((Number(fuelPrice) - Number(baseFuelPrice)) * Number(litersPerHa));
}

export function stripFuelSurchargeLines(lineItems) {
  return (lineItems || []).filter((li) => li.line_type !== 'fuel_surcharge');
}

/**
 * Insert fuel surcharge row(s).
 * - Summary settlement lines: one plantation-level fuel row under Spray.
 * - Estate lines (pre / legacy): one fuel row under each Spray estate line.
 */
export function appendFuelSurchargeLines(
  lineItems,
  { enabled, fuelPrice, baseFuelPrice = BASE_FUEL_PRICE, litersPerHa = FUEL_LITERS_PER_HA }
) {
  const baseLines = stripFuelSurchargeLines(lineItems);
  if (!enabled || !baseLines.length) return baseLines;

  const price = Number(fuelPrice);
  if (!Number.isFinite(price)) return baseLines;

  const ratePerHa = fuelSurchargeRatePerHa(price, baseFuelPrice, litersPerHa);
  if (ratePerHa === 0) return baseLines;

  const isSummary = baseLines.some(
    (li) => li.line_style === 'summary' || li.estate_id == null || li.estate_id === ''
  );

  if (isSummary) {
    const result = [];
    let sprayQty = 0;
    let sprayDate = null;
    let monthHint = '';
    for (const line of baseLines) {
      result.push(line);
      if (line.mission_type !== 'Spray' || !(Number(line.qty) > 0)) continue;
      sprayQty = round2(sprayQty + (Number(line.qty) || 0));
      sprayDate = line.date || sprayDate;
      monthHint = line.description || monthHint;
    }
    if (sprayQty > 0) {
      const monthMatch = String(monthHint).match(/-([A-Za-z]+)\s*$/);
      const month = monthMatch ? monthMatch[1] : '';
      result.push({
        date: sprayDate,
        activity: 'Spraying-Plantation',
        description: month ? `Fuel Surcharge -${month}` : 'Fuel Surcharge',
        qty: sprayQty,
        plan_count: null,
        rate: ratePerHa,
        amount: round2(sprayQty * ratePerHa),
        sku: '',
        mission_type: 'FuelSurcharge',
        line_type: 'fuel_surcharge',
        line_style: 'summary',
        parent_mission_type: 'Spray',
        estate_id: null,
        fuel_price: price,
        fuel_base_price: Number(baseFuelPrice),
        fuel_liters_per_ha: Number(litersPerHa),
      });
    }
    return result;
  }

  const result = [];
  for (const line of baseLines) {
    result.push(line);
    // Credit-note estate lines can be negative when that estate was over-covered.
    if (line.mission_type !== 'Spray' || Math.abs(Number(line.qty) || 0) < 0.009) continue;

    const qty = round2(line.qty);
    const estateName = String(line.estate_name || '').trim() || 'Estate';
    const billedMatch = String(line.description || '').match(
      /billed [\d.,]+ − completed [\d.,]+(?: · over by [\d.,]+ Ha)?/
    );
    result.push({
      activity: `Service: Spraying - ${estateName} Fuel surcharge`,
      description: billedMatch
        ? `Fuel surcharge · ${billedMatch[0]}`
        : String(line.description || '').replace(/\(Hectare\)$/i, ' Fuel surcharge'),
      qty,
      // Fuel surcharge reuses spray Ha — never carry plan_count (would double-count plans).
      plan_count: null,
      rate: ratePerHa,
      amount: round2(qty * ratePerHa),
      sku: '',
      mission_type: 'FuelSurcharge',
      line_type: 'fuel_surcharge',
      parent_mission_type: 'Spray',
      estate_id: line.estate_id,
      estate_name: estateName,
      date: line.date || null,
      fuel_price: price,
      fuel_base_price: Number(baseFuelPrice),
      fuel_liters_per_ha: Number(litersPerHa),
    });
  }
  return result;
}

export function isBillableServiceLine(line) {
  return line && line.line_type !== 'fuel_surcharge';
}

/** Unique service plans only (excludes fuel surcharge rows). */
export function sumInvoiceLinePlans(lineItems) {
  return (lineItems || []).reduce((sum, li) => {
    if (!isBillableServiceLine(li)) return sum;
    return sum + (Number(li.plan_count) || 0);
  }, 0);
}

/** Service Ha only (excludes fuel surcharge so spray Ha is not doubled). */
export function sumInvoiceLineHa(lineItems) {
  return round2(
    (lineItems || []).reduce((sum, li) => {
      if (!isBillableServiceLine(li)) return sum;
      return sum + (Number(li.qty) || 0);
    }, 0)
  );
}

export function sumLineItemsAmount(lineItems) {
  return round2((lineItems || []).reduce((s, li) => s + (Number(li.amount) || 0), 0));
}

export function applyFuelSurchargeToDraft(draft, fuelOptions) {
  if (!draft) return draft;
  const lines = appendFuelSurchargeLines(draft.line_items, fuelOptions);
  return {
    ...draft,
    line_items: lines,
    subtotal: sumLineItemsAmount(lines),
  };
}
