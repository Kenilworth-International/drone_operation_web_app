import React, { useMemo, useState } from 'react';
import {
  useListPlantationInitialBalancesQuery,
  useSetPlantationInitialBalanceEditableMutation,
} from '../../../api/services NodeJs/mappingHierarchyApi';

/**
 * ICT master: plantation opening balance (plantations.initial_balance_1030).
 * Values are entered once in Corporate Customer and then locked. Editing stays
 * disabled unless ICT enables it here; the next save locks it again.
 */
export default function InitialBalanceMasterPanel({ onMessage }) {
  const { data: payload, isLoading, refetch } = useListPlantationInitialBalancesQuery();
  const [setEditable] = useSetPlantationInitialBalanceEditableMutation();
  const [busyId, setBusyId] = useState(null);
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const list = Array.isArray(payload?.data) ? payload.data : [];
    const q = search.trim().toLowerCase();
    return q ? list.filter((r) => String(r.plantation || '').toLowerCase().includes(q)) : list;
  }, [payload, search]);

  const asOf = payload?.as_of || '2026-11-01';

  const toggle = async (row, enable) => {
    const name = row.plantation;
    if (
      enable &&
      !window.confirm(
        `Enable editing of the initial balance for ${name}?\n\nIt stays editable until the next save, which locks it again.`
      )
    ) {
      return;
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
            locks it again.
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
                  const isSet = row.initial_balance_1030 != null && row.initial_balance_1030 !== '';
                  const locked = isSet && Number(row.initial_balance_1030_locked) === 1;
                  return (
                    <tr key={row.id}>
                      <td>{row.plantation}</td>
                      <td>
                        {isSet
                          ? Number(row.initial_balance_1030).toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })
                          : '—'}
                      </td>
                      <td>{isSet ? String(row.initial_balance_1030_as_of || asOf).slice(0, 10) : '—'}</td>
                      <td>
                        <span
                          className={
                            locked
                              ? 'status-chip-master-data active-master-data ictmdx-status-chip ictmdx-status-chip--active'
                              : 'status-chip-master-data inactive-master-data ictmdx-status-chip ictmdx-status-chip--inactive'
                          }
                        >
                          {!isSet ? 'Not set' : locked ? 'Locked' : 'Editing enabled'}
                        </span>
                      </td>
                      <td>
                        {row.set_by_name
                          ? `${row.set_by_name}${
                              row.initial_balance_1030_set_at
                                ? ` · ${String(row.initial_balance_1030_set_at).slice(0, 10)}`
                                : ''
                            }`
                          : '—'}
                      </td>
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
    </div>
  );
}
