import React, { useEffect, useMemo, useState } from 'react';
import DatePicker from 'react-datepicker';
import * as XLSX from 'xlsx-js-style';
import { FiDownload } from 'react-icons/fi';
import 'react-datepicker/dist/react-datepicker.css';
import '../../../styles/planExecutionReport.css';
import '../../../styles/planStatusReport.css';
import { useLazyGetPlanStatusReportQuery } from '../../../api/services NodeJs/financeReportApi';
import { useSyncShellPeriod } from './ReportsPeriodContext';

const toYmd = (date) => date.toLocaleDateString('en-CA');
const toDisplay = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('en-CA');
};
const fmt = (v) => (Number(v) || 0).toFixed(2);

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'deactivated', label: 'Deactivated' },
  { value: 'manager_pending', label: 'Manager pending' },
  { value: 'resources_not_assigned', label: 'Resources not assigned' },
  { value: 'ops_ongoing', label: 'Ops ongoing' },
  { value: 'completed', label: 'Completed' },
];

const STATUS_SHORT = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label]));

const EXCEL_BORDER = {
  top: { style: 'thin', color: { rgb: '9CA3AF' } },
  bottom: { style: 'thin', color: { rgb: '9CA3AF' } },
  left: { style: 'thin', color: { rgb: '9CA3AF' } },
  right: { style: 'thin', color: { rgb: '9CA3AF' } },
};

const EXCEL_STATUS_FILL = {
  completed: 'D1FAE5',
  ops_ongoing: 'DBEAFE',
  manager_pending: 'FEF3C7',
  resources_not_assigned: 'EDE9FE',
  deactivated: 'FEE2E2',
};

const HEADERS = [
  'Date',
  'Plan ID',
  'Plan Size (Ha)',
  'Status',
  'Pilot Completed (Ha)',
  'Ops Completed (Ha)',
  'Pilot',
  'Estate',
  'Vehicle',
  'Driver',
];

/** Group consecutive plans that share a date so the Date cell can be merged. */
function groupByDate(plans) {
  const groups = [];
  plans.forEach((p) => {
    const last = groups[groups.length - 1];
    if (last && last.date === p.date) last.plans.push(p);
    else groups.push({ date: p.date, plans: [p] });
  });
  return groups;
}

const PlanStatusReport = () => {
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });
  const [endDate, setEndDate] = useState(new Date());
  useSyncShellPeriod(setStartDate, setEndDate);
  const [statusFilter, setStatusFilter] = useState('all');
  const [estateFilter, setEstateFilter] = useState('');
  const [pilotFilter, setPilotFilter] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const [trigger, { data, isFetching }] = useLazyGetPlanStatusReportQuery();

  useEffect(() => {
    if (!startDate || endDate == null) return;
    trigger({ start_date: toYmd(startDate), end_date: toYmd(endDate) }, true);
  }, [startDate, endDate, trigger]);

  const allPlans = useMemo(() => data?.plans || [], [data]);

  const estateOptions = useMemo(
    () => [...new Set(allPlans.map((p) => p.estate).filter(Boolean))].sort(),
    [allPlans]
  );
  const pilotOptions = useMemo(() => {
    const set = new Set();
    allPlans.forEach((p) => {
      String(p.pilot_names || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((n) => set.add(n));
    });
    return [...set].sort();
  }, [allPlans]);

  const plans = useMemo(
    () =>
      allPlans.filter((p) => {
        if (statusFilter !== 'all' && p.status_code !== statusFilter) return false;
        if (estateFilter && p.estate !== estateFilter) return false;
        if (pilotFilter && !String(p.pilot_names || '').split(',').map((s) => s.trim()).includes(pilotFilter)) {
          return false;
        }
        if (planFilter && !String(p.plan_id).includes(planFilter.trim())) return false;
        return true;
      }),
    [allPlans, statusFilter, estateFilter, pilotFilter, planFilter]
  );

  const groups = useMemo(() => groupByDate(plans), [plans]);

  const totals = useMemo(
    () => ({
      size: plans.reduce((s, p) => s + (Number(p.plan_size_ha) || 0), 0),
      pilot: plans.reduce((s, p) => s + (Number(p.pilot_completed_ha) || 0), 0),
      ops: plans.reduce((s, p) => s + (Number(p.ops_completed_ha) || 0), 0),
    }),
    [plans]
  );

  const statusCounts = useMemo(() => {
    const counts = {};
    plans.forEach((p) => {
      counts[p.status_code] = (counts[p.status_code] || 0) + 1;
    });
    return counts;
  }, [plans]);

  const exportExcel = () => {
    const aoa = [HEADERS];
    const merges = [];
    const statusByRow = [];
    let row = 1;

    groups.forEach((g) => {
      const startRow = row;
      g.plans.forEach((p, idx) => {
        statusByRow.push(p.status_code);
        aoa.push([
          idx === 0 ? toDisplay(g.date) : '',
          p.plan_id,
          fmt(p.plan_size_ha),
          p.status,
          fmt(p.pilot_completed_ha),
          fmt(p.ops_completed_ha),
          p.pilot_names || '',
          p.estate || '',
          p.vehicle_no || '',
          p.driver_name || '',
        ]);
        row += 1;
      });
      if (row - 1 > startRow) merges.push({ s: { r: startRow, c: 0 }, e: { r: row - 1, c: 0 } });
    });

    if (plans.length > 0) {
      statusByRow.push('total');
      aoa.push([
        'Total',
        `${plans.length} plans`,
        fmt(totals.size),
        '',
        fmt(totals.pilot),
        fmt(totals.ops),
        '',
        '',
        '',
        '',
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (merges.length > 0) ws['!merges'] = merges;
    ws['!cols'] = [
      { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 34 }, { wch: 20 },
      { wch: 18 }, { wch: 28 }, { wch: 22 }, { wch: 14 }, { wch: 22 },
    ];

    const headerStyle = {
      font: { bold: true, color: { rgb: '004B71' } },
      fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: EXCEL_BORDER,
    };
    HEADERS.forEach((h, c) => {
      const addr = XLSX.utils.encode_cell({ r: 0, c });
      if (!ws[addr]) ws[addr] = { t: 's', v: h };
      ws[addr].s = headerStyle;
    });

    for (let r = 1; r < aoa.length; r += 1) {
      const kind = statusByRow[r - 1];
      for (let c = 0; c < HEADERS.length; c += 1) {
        const addr = XLSX.utils.encode_cell({ r, c });
        if (!ws[addr]) ws[addr] = { t: 's', v: '' };
        const style = {
          alignment: { horizontal: 'center', vertical: 'center', wrapText: c === 3 },
          border: EXCEL_BORDER,
        };
        if (kind === 'total') {
          style.font = { bold: true };
          style.fill = { patternType: 'solid', fgColor: { rgb: 'E0E7FF' } };
        } else if (c === 3 && EXCEL_STATUS_FILL[kind]) {
          style.fill = { patternType: 'solid', fgColor: { rgb: EXCEL_STATUS_FILL[kind] } };
        }
        ws[addr].s = style;
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PlanStatus');
    const exportEnd = endDate ?? startDate;
    XLSX.writeFile(wb, `Management_Plan_Status_${toYmd(startDate)}_to_${toYmd(exportEnd)}.xlsx`);
  };

  const controlsDisabled = isFetching;
  const onRangeChange = (dates) => {
    const [start, end] = dates ?? [];
    if (start == null && end == null) return;
    setStartDate(start);
    setEndDate(end);
  };

  return (
    <div className="plan-excu-container">
      <div className={`plan-excu-filters${controlsDisabled ? ' plan-excu-filters-disabled' : ''}`}>
        <div className="plan-excu-filters-inner">
          <div className="plan-excu-top">
            <div className="plan-excu-date-range">
              <label>Date range</label>
              <DatePicker
                selectsRange
                startDate={startDate}
                endDate={endDate}
                onChange={onRangeChange}
                disabled={controlsDisabled}
                dateFormat="dd-MM-yyyy"
                placeholderText="Select date range"
                className="plan-excu-range-input"
              />
            </div>
            <div className="plan-excu-align">
              <select value={statusFilter} disabled={controlsDisabled} onChange={(e) => setStatusFilter(e.target.value)}>
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div className="plan-excu-align">
              <select value={estateFilter} disabled={controlsDisabled} onChange={(e) => setEstateFilter(e.target.value)}>
                <option value="">All Estates</option>
                {estateOptions.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </div>
            <div className="plan-excu-align">
              <select value={pilotFilter} disabled={controlsDisabled} onChange={(e) => setPilotFilter(e.target.value)}>
                <option value="">All Pilots</option>
                {pilotOptions.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="plan-excu-align">
              <input
                type="text"
                inputMode="numeric"
                placeholder="Plan ID"
                value={planFilter}
                disabled={controlsDisabled}
                onChange={(e) => setPlanFilter(e.target.value)}
                className="plan-excu-range-input"
                style={{ minWidth: 100, width: 110 }}
              />
            </div>
            <div className="plan-excu-align">
              <button
                type="button"
                disabled={controlsDisabled || plans.length === 0}
                onClick={exportExcel}
                className="flex items-center bg-green-500 text-white m-0 plan-excu-excel-btn"
              >
                <FiDownload className="mr-2" /> Excel
              </button>
            </div>
          </div>
          {plans.length > 0 && (
            <div className="plan-status-summary">
              {Object.keys(STATUS_SHORT)
                .filter((k) => k !== 'all' && statusCounts[k])
                .map((k) => (
                  <span key={k} className="plan-status-summary-chip">
                    {STATUS_SHORT[k]}<strong>{statusCounts[k]}</strong>
                  </span>
                ))}
            </div>
          )}
        </div>
      </div>

      <div className="plan-excu-table-wrap">
        {isFetching && (
          <div className="plan-excu-fetch-overlay" aria-live="polite">Loading…</div>
        )}
        <table className={`plan-excu-table plan-status-table${isFetching ? ' plan-excu-table-dimmed' : ''}`}>
          <thead>
            <tr>
              {HEADERS.map((h) => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) =>
              g.plans.map((p, idx) => (
                <tr key={p.plan_id}>
                  {idx === 0 && (
                    <td rowSpan={g.plans.length} className="plan-excu-lead-merge plan-status-date">
                      {toDisplay(g.date)}
                    </td>
                  )}
                  <td className="plan-status-num">{p.plan_id}</td>
                  <td className="plan-status-num">{fmt(p.plan_size_ha)}</td>
                  <td className="plan-status-left">
                    <span className={`plan-status-badge is-${p.status_code}`}>{p.status}</span>
                  </td>
                  <td className="plan-status-num">{fmt(p.pilot_completed_ha)}</td>
                  <td className="plan-status-num">{fmt(p.ops_completed_ha)}</td>
                  <td className="plan-status-left plan-status-pilots">{p.pilot_names || '—'}</td>
                  <td>{p.estate || '—'}</td>
                  <td>{p.vehicle_no || '—'}</td>
                  <td>{p.driver_name || '—'}</td>
                </tr>
              ))
            )}
            {plans.length > 0 && (
              <tr className="plan-excu-row-grand">
                <td>Total</td>
                <td>{plans.length}</td>
                <td>{fmt(totals.size)}</td>
                <td></td>
                <td>{fmt(totals.pilot)}</td>
                <td>{fmt(totals.ops)}</td>
                <td colSpan={4}></td>
              </tr>
            )}
            {plans.length === 0 && (
              <tr>
                <td colSpan={HEADERS.length} style={{ textAlign: 'center' }}>
                  {isFetching ? 'Loading…' : 'No data available'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default PlanStatusReport;
