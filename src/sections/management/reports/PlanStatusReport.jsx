import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bars } from 'react-loader-spinner';
import * as XLSX from 'xlsx-js-style';
import { useLazyGetPlanStatusReportQuery } from '../../../api/services NodeJs/financeReportApi';
import { useGetReportPlantationsQuery } from '../../../api/services NodeJs/monthlyPlantationReportApi';
import { useOpsReportWorkspace } from './OpsReportWorkspaceContext';
import {
  OpsFilterToolbar,
  OpsMultiMonthControls,
  OpsPlantationChipControls,
} from './OpsPeriodControls';
import './reportsDecisionShell.css';
import '../../../styles/planStatusReport.css';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const formatMonthLabel = (ym) => {
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES[parseInt(m, 10) - 1]} ${y}`;
};
const currentYearMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const fmt = (v) => (Number(v) || 0).toFixed(2);

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'deactivated', label: 'Deactivated' },
  { value: 'manager_pending', label: 'Manager pending' },
  { value: 'resources_not_assigned', label: 'Resources not assigned' },
  { value: 'ops_ongoing', label: 'Ops ongoing' },
  { value: 'completed', label: 'Completed' },
];
const STATUS_TEXT = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label]));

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

const PlanStatusReport = ({ onExportReady }) => {
  const workspace = useOpsReportWorkspace();
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [selectedMonths, setSelectedMonths] = useState([currentYearMonth()]);
  const [selectedPlantations, setSelectedPlantations] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [estateFilter, setEstateFilter] = useState('');
  const [pilotFilter, setPilotFilter] = useState('');
  const [planFilter, setPlanFilter] = useState('');

  const { data: plantations = [], isLoading: loadingPlantations } = useGetReportPlantationsQuery();
  const [trigger, { data: report, isFetching, error }] = useLazyGetPlanStatusReportQuery();
  const plantationsInitialized = useRef(false);

  const monthOptions = useMemo(() => {
    const opts = [];
    const now = new Date();
    for (let i = 0; i < 24; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      opts.push({ value: ym, label: formatMonthLabel(ym) });
    }
    return opts;
  }, []);

  const toggleMonth = (ym) =>
    setSelectedMonths((prev) => {
      if (prev.includes(ym)) {
        const next = prev.filter((m) => m !== ym);
        return next.length > 0 ? next : prev;
      }
      return [...prev, ym].sort();
    });
  const togglePlantation = (id) =>
    setSelectedPlantations((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((p) => p !== id);
        return next.length > 0 ? next : prev;
      }
      return [...prev, id];
    });

  const loadReport = () => {
    if (selectedMonths.length === 0 || selectedPlantations.length === 0) return;
    const allSelected = plantations.length > 0 && selectedPlantations.length === plantations.length;
    trigger({
      months: [...selectedMonths].sort(),
      // All plantations selected = no restriction (also keeps plans with no plantation)
      plantation_ids: allSelected ? undefined : selectedPlantations,
    });
  };

  // Default: every plantation selected, then load once
  useEffect(() => {
    if (plantations.length > 0 && !plantationsInitialized.current) {
      plantationsInitialized.current = true;
      setSelectedPlantations(plantations.map((p) => p.id));
      trigger({ months: [currentYearMonth()] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plantations]);

  const allPlans = useMemo(() => report?.plans || [], [report]);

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
        if (
          pilotFilter
          && !String(p.pilot_names || '').split(',').map((s) => s.trim()).includes(pilotFilter)
        ) {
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
    if (plans.length === 0) return;
    const aoa = [HEADERS];
    const merges = [];
    const kinds = [];
    let row = 1;

    groups.forEach((g) => {
      const startRow = row;
      g.plans.forEach((p, idx) => {
        kinds.push(p.status_code);
        aoa.push([
          idx === 0 ? g.date : '',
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

    kinds.push('total');
    aoa.push([
      'Total', `${plans.length} plans`, fmt(totals.size), '',
      fmt(totals.pilot), fmt(totals.ops), '', '', '', '',
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (merges.length > 0) ws['!merges'] = merges;
    ws['!cols'] = [
      { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 40 }, { wch: 20 },
      { wch: 18 }, { wch: 28 }, { wch: 22 }, { wch: 14 }, { wch: 22 },
    ];
    HEADERS.forEach((h, c) => {
      const addr = XLSX.utils.encode_cell({ r: 0, c });
      if (!ws[addr]) ws[addr] = { t: 's', v: h };
      ws[addr].s = {
        font: { bold: true, color: { rgb: '004B71' } },
        fill: { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: EXCEL_BORDER,
      };
    });
    for (let r = 1; r < aoa.length; r += 1) {
      const kind = kinds[r - 1];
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
    const sorted = [...selectedMonths].sort();
    XLSX.writeFile(wb, `Management_Plan_Status_${sorted.join('_') || 'report'}.xlsx`);
  };

  useEffect(() => {
    onExportReady?.(() => exportExcel());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, groups, totals, selectedMonths, onExportReady]);

  const toolbar = (
    <OpsFilterToolbar
      filtersOpen={filtersOpen}
      onToggleFilters={() => setFiltersOpen((v) => !v)}
      filterSummary={`Filters · ${selectedMonths.length} mo · ${selectedPlantations.length} pl`}
      primary={
        <>
          <div className="rds-ops-controls-block rds-ops-controls-inline">
            <span className="rds-ops-controls-label">Status</span>
            <label className="rds-ops-field rds-ops-field-inline">
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="rds-ops-controls-block rds-ops-controls-inline">
            <span className="rds-ops-controls-label">Estate</span>
            <label className="rds-ops-field rds-ops-field-inline">
              <select value={estateFilter} onChange={(e) => setEstateFilter(e.target.value)}>
                <option value="">All</option>
                {estateOptions.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </label>
          </div>
          <div className="rds-ops-controls-block rds-ops-controls-inline">
            <span className="rds-ops-controls-label">Pilot</span>
            <label className="rds-ops-field rds-ops-field-inline">
              <select value={pilotFilter} onChange={(e) => setPilotFilter(e.target.value)}>
                <option value="">All</option>
                {pilotOptions.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          </div>
          <div className="rds-ops-controls-block rds-ops-controls-inline">
            <span className="rds-ops-controls-label">Plan</span>
            <label className="rds-ops-field rds-ops-field-inline">
              <input
                type="text"
                inputMode="numeric"
                placeholder="Plan ID"
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
                style={{ maxWidth: '5.5rem' }}
              />
            </label>
          </div>
          <button
            type="button"
            className="rds-ops-view-btn is-active"
            onClick={loadReport}
            disabled={isFetching || selectedMonths.length === 0 || selectedPlantations.length === 0}
          >
            Generate
          </button>
        </>
      }
      filters={
        <>
          <OpsMultiMonthControls
            options={monthOptions}
            selected={selectedMonths}
            onToggle={toggleMonth}
            onSelectAll={() => setSelectedMonths(monthOptions.map((o) => o.value).sort())}
            onClear={() => setSelectedMonths([])}
            disabled={isFetching}
          />
          <OpsPlantationChipControls
            plantations={plantations}
            selected={selectedPlantations}
            onToggle={togglePlantation}
            onSelectAll={() => setSelectedPlantations(plantations.map((p) => p.id))}
            onClear={() => setSelectedPlantations([])}
            loading={loadingPlantations}
            disabled={isFetching}
          />
        </>
      }
    />
  );

  useEffect(() => {
    if (!workspace?.setSidebar) return undefined;
    workspace.setSidebar(toolbar);
    return () => workspace.clearSidebar?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    workspace?.setSidebar,
    filtersOpen,
    monthOptions,
    selectedMonths,
    selectedPlantations,
    plantations,
    loadingPlantations,
    statusFilter,
    estateFilter,
    pilotFilter,
    planFilter,
    estateOptions,
    pilotOptions,
    isFetching,
  ]);

  const renderBody = () => {
    if (isFetching && !report) {
      return (
        <div className="rds-loading">
          <Bars height={40} width={40} color="#1e3a5f" visible />
        </div>
      );
    }
    if (error) {
      return <div className="rds-empty">Failed to load report. Check API connection and try again.</div>;
    }
    if (!report) {
      return <div className="rds-empty">Select months and plantations, then Generate.</div>;
    }
    return (
      <>
        <div className="rds-metric-strip">
          <div className="rds-metric-strip-item">
            <div className="rds-metric-strip-lbl">Plans</div>
            <div className="rds-metric-strip-val">{plans.length}</div>
          </div>
          <div className="rds-metric-strip-item">
            <div className="rds-metric-strip-lbl">Plan size (Ha)</div>
            <div className="rds-metric-strip-val">{totals.size.toFixed(1)}</div>
          </div>
          <div className="rds-metric-strip-item">
            <div className="rds-metric-strip-lbl">Completed (pilot)</div>
            <div className="rds-metric-strip-val">{totals.pilot.toFixed(1)}</div>
          </div>
          <div className="rds-metric-strip-item">
            <div className="rds-metric-strip-lbl">Completed (ops)</div>
            <div className="rds-metric-strip-val">{totals.ops.toFixed(1)}</div>
          </div>
          {Object.keys(STATUS_TEXT)
            .filter((k) => k !== 'all' && statusCounts[k])
            .map((k) => (
              <div key={k} className="rds-metric-strip-item">
                <div className="rds-metric-strip-lbl">{STATUS_TEXT[k]}</div>
                <div className="rds-metric-strip-val">{statusCounts[k]}</div>
              </div>
            ))}
        </div>
        <div className={`rds-table-wrap${isFetching ? ' plan-status-dim' : ''}`}>
          <table className="rds-table plan-status-table">
            <thead>
              <tr>
                {HEADERS.map((h, i) => (
                  <th key={h} className={i === 1 || i === 2 || i === 4 || i === 5 ? 'num' : ''}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) =>
                g.plans.map((p, idx) => (
                  <tr key={p.plan_id} className={idx === 0 ? 'plan-status-group-start' : ''}>
                    {idx === 0 && (
                      <td rowSpan={g.plans.length} className="plan-status-date">{g.date}</td>
                    )}
                    <td className="num">{p.plan_id}</td>
                    <td className="num">{fmt(p.plan_size_ha)}</td>
                    <td>
                      <span className={`plan-status-badge is-${p.status_code}`}>
                        {STATUS_TEXT[p.status_code] || p.status}
                      </span>
                      {p.status_code === 'deactivated' && p.deactivate_reason && (
                        <span className="plan-status-reason" title={p.deactivate_reason}>
                          {p.deactivate_reason}
                        </span>
                      )}
                    </td>
                    <td className="num">{fmt(p.pilot_completed_ha)}</td>
                    <td className="num">{fmt(p.ops_completed_ha)}</td>
                    <td>{p.pilot_names || '—'}</td>
                    <td>{p.estate || '—'}</td>
                    <td>{p.vehicle_no || '—'}</td>
                    <td>{p.driver_name || '—'}</td>
                  </tr>
                ))
              )}
              {plans.length === 0 && (
                <tr>
                  <td colSpan={HEADERS.length} style={{ textAlign: 'center' }}>No plans for this selection</td>
                </tr>
              )}
            </tbody>
            {plans.length > 0 && (
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="num">{plans.length}</td>
                  <td className="num">{fmt(totals.size)}</td>
                  <td></td>
                  <td className="num">{fmt(totals.pilot)}</td>
                  <td className="num">{fmt(totals.ops)}</td>
                  <td colSpan={4}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </>
    );
  };

  return (
    <div className="rds-ops-data">
      {!workspace && toolbar}
      {renderBody()}
    </div>
  );
};

export default PlanStatusReport;
