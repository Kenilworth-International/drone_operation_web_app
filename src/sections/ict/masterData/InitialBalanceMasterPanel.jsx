import React, { useMemo, useState } from 'react';
import {
  useListPlantationInitialBalancesQuery,
  useSetPlantationInitialBalanceEditableMutation,
  useListEstateInitialBalancesQuery,
  useSetEstateInitialBalanceEditableMutation,
} from '../../../api/services NodeJs/mappingHierarchyApi';
import { useConfirmDialog } from '../../../components/ConfirmDialog';

const formatAmount = (v) =>
  Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const isEstateInvoicing = (row) =>
  row?.plantation_invoicing != null && Number(row.plantation_invoicing) === 0;

function StatusChip({ isSet, locked }) {
  return (
    <span
      className={
        locked
          ? 'status-chip-master-data active-master-data ictmdx-status-chip ictmdx-status-chip--active'
          : 'status-chip-master-data inactive-master-data ictmdx-status-chip ictmdx-status-chip--inactive'
      }
    >
      {!isSet ? 'Not set' : locked ? 'Locked' : 'Editing enabled'}
    </span>
  );
}

function setByLabel(row) {
  if (!row.set_by_name) return '—';
  return `${row.set_by_name}${
    row.initial_balance_1030_set_at ? ` · ${String(row.initial_balance_1030_set_at).slice(0, 10)}` : ''
  }`;
}

/** Estate-based plantation: one balance row per estate. */
function EstateBalanceRows({ plantation, asOf, onMessage, askConfirm }) {
  const { data: payload, isLoading, refetch } = useListEstateInitialBalancesQuery(plantation.id);
  const [setEditable] = useSetEstateInitialBalanceEditableMutation();
  const [busyId, setBusyId] = useState(null);
  const estates = Array.isArray(payload?.data) ? payload.data : [];

  const toggle = async (estate, enable) => {
    if (enable) {
      const ok = await askConfirm({
        title: 'Enable initial balance editing',
        message: `Enable editing of the initial balance for ${estate.estate} (${plantation.plantation})?\n\nIt stays editable until the next save, which locks it again.`,
        confirmLabel: 'Enable editing',
        tone: 'warning',
      });
      if (!ok) return;
    }
    setBusyId(estate.id);
    try {
      await setEditable({ id: estate.id, plantation_id: plantation.id, enable }).unwrap();
      onMessage?.({
        type: 'success',
        text: enable ? `Editing enabled for ${estate.estate}.` : `Initial balance locked for ${estate.estate}.`,
      });
      await refetch();
    } catch (err) {
      onMessage?.({
        type: 'error',
        text: err?.data?.message || err?.error || err?.message || 'Update failed',
      });
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) {
    return (
      <tr>
        <td colSpan={6} style={{ paddingLeft: 28 }}>
          Loading estates…
        </td>
      </tr>
    );
  }
  if (!estates.length) {
    return (
      <tr>
        <td colSpan={6} style={{ paddingLeft: 28 }}>
          No active estates.
        </td>
      </tr>
    );
  }
  return estates.map((estate) => {
    const isSet = estate.initial_balance_1030 != null && estate.initial_balance_1030 !== '';
    const locked = isSet && Number(estate.initial_balance_1030_locked) === 1;
    return (
      <tr key={`estate-${estate.id}`}>
        <td style={{ paddingLeft: 28 }}>↳ {estate.estate}</td>
        <td>{isSet ? formatAmount(estate.initial_balance_1030) : '—'}</td>
        <td>{isSet ? String(estate.initial_balance_1030_as_of || asOf).slice(0, 10) : '—'}</td>
        <td>
          <StatusChip isSet={isSet} locked={locked} />
        </td>
        <td>{setByLabel(estate)}</td>
        <td>
          {isSet ? (
            <button
              type="button"
              className="action-btn-master-data neutral-master-data"
              disabled={busyId === estate.id}
              onClick={() => toggle(estate, locked)}
            >
              {busyId === estate.id ? 'Please wait…' : locked ? 'Enable editing' : 'Lock again'}
            </button>
          ) : null}
        </td>
      </tr>
    );
  });
}

/**
 * ICT master: plantation opening balance (plantations.initial_balance_1030).
 * Values are entered once in Corporate Customer and then locked. Editing stays
 * disabled unless ICT enables it here; the next save locks it again.
 * Estate-based plantations keep the balance per estate (estates.initial_balance_1030).
 */
export default function InitialBalanceMasterPanel({ onMessage }) {
  const { data: payload, isLoading, refetch } = useListPlantationInitialBalancesQuery();
  const [setEditable] = useSetPlantationInitialBalanceEditableMutation();
  const [busyId, setBusyId] = useState(null);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  const [askConfirm, confirmDialog] = useConfirmDialog();

  const rows = useMemo(() => {
    const list = Array.isArray(payload?.data) ? payload.data : [];
    const q = search.trim().toLowerCase();
    return q ? list.filter((r) => String(r.plantation || '').toLowerCase().includes(q)) : list;
  }, [payload, search]);

  const asOf = payload?.as_of || '2026-11-01';

  const toggleExpanded = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggle = async (row, enable) => {
    const name = row.plantation;
    if (enable) {
      const ok = await askConfirm({
        title: 'Enable initial balance editing',
        message: `Enable editing of the initial balance for ${name}?\n\nIt stays editable until the next save, which locks it again.`,
        confirmLabel: 'Enable editing',
        tone: 'warning',
      });
      if (!ok) return;
    }
    setBusyId(row.id);
    try {
      await setEditable({ id: row.id, enable }).unwrap();
      onMessage?.({
        type: 'success',
        text: enable ? `Editing enabled for ${name}.` : `Initial balance locked for ${name}.`,
      });
      await refetch();
    } catch (err) {
      onMessage?.({
        type: 'error',
        text: err?.data?.message || err?.error || err?.message || 'Update failed',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="vehicle-admin-card-master-data">
      <div className="master-data-chemicals-head-master-data">
        <div className="master-data-chemicals-head-text-master-data">
          <h3>Plantation Initial Balance</h3>
          <p className="vehicle-master-note-master-data">
            Opening balance as of {asOf} (`plantations.initial_balance_1030`). Entered once in Corporate
            Customer, then locked. Enable editing here only when a correction is needed; the next save
            locks it again. Plantations invoiced per estate keep one balance per estate.
          </p>
        </div>
        <input
          type="search"
          className="master-edit-input-master-data"
          style={{ maxWidth: 240 }}
          placeholder="Search plantation…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="vehicle-table-wrap-master-data" style={{ marginTop: 12 }}>
        {isLoading ? (
          <p className="vehicle-master-note-master-data">Loading…</p>
        ) : (
          <table className="vehicle-table-master-data">
            <thead>
              <tr>
                <th>Plantation</th>
                <th>Initial balance (LKR)</th>
                <th>As of</th>
                <th>Status</th>
                <th>Set by</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6}>No plantations found.</td>
                </tr>
              ) : (
                rows.map((row) => {
                  if (isEstateInvoicing(row)) {
                    const open = expanded.has(row.id);
                    return (
                      <React.Fragment key={row.id}>
                        <tr>
                          <td>{row.plantation}</td>
                          <td colSpan={4}>Invoiced per estate - balance kept for each estate</td>
                          <td>
                            <button
                              type="button"
                              className="action-btn-master-data neutral-master-data"
                              onClick={() => toggleExpanded(row.id)}
                            >
                              {open ? 'Hide estates' : 'Show estates'}
                            </button>
                          </td>
                        </tr>
                        {open ? (
                          <EstateBalanceRows
                            plantation={row}
                            asOf={asOf}
                            onMessage={onMessage}
                            askConfirm={askConfirm}
                          />
                        ) : null}
                      </React.Fragment>
                    );
                  }
                  const isSet = row.initial_balance_1030 != null && row.initial_balance_1030 !== '';
                  const locked = isSet && Number(row.initial_balance_1030_locked) === 1;
                  return (
                    <tr key={row.id}>
                      <td>{row.plantation}</td>
                      <td>{isSet ? formatAmount(row.initial_balance_1030) : '—'}</td>
                      <td>{isSet ? String(row.initial_balance_1030_as_of || asOf).slice(0, 10) : '—'}</td>
                      <td>
                        <StatusChip isSet={isSet} locked={locked} />
                      </td>
                      <td>{setByLabel(row)}</td>
                      <td>
                        {isSet ? (
                          <button
                            type="button"
                            className="action-btn-master-data neutral-master-data"
                            disabled={busyId === row.id}
                            onClick={() => toggle(row, locked)}
                          >
                            {busyId === row.id ? 'Please wait…' : locked ? 'Enable editing' : 'Lock again'}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}
