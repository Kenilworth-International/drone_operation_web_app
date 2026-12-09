import React, { useMemo, useState } from 'react';
import {
  useGetWorkshopEstimateApprovalsQuery,
  useDecideWorkshopEstimateMutation,
} from '../../api/services NodeJs/workshopEstimateApprovalsApi';
import { useGetTechniciansQuery } from '../../api/services NodeJs/maintenanceApi';
import '../../styles/maintenance.css';

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

export default function WorkshopEstimateApprovals() {
  const [tab, setTab] = useState('pending');
  const { data: rows = [], isLoading, refetch } = useGetWorkshopEstimateApprovalsQuery(tab);
  const { data: technicians = [] } = useGetTechniciansQuery();
  const [decide, { isLoading: deciding }] = useDecideWorkshopEstimateMutation();
  const [selected, setSelected] = useState(null);
  const [techId, setTechId] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [message, setMessage] = useState('');

  const list = useMemo(() => (Array.isArray(rows) ? rows : []), [rows]);

  const openDecide = (row) => {
    setSelected(row);
    setTechId(String(row.approved_technician_id || row.estimated_technician_id || ''));
    setDeclineReason('');
    setMessage('');
  };

  const handleDecide = async (decision) => {
    if (!selected?.id) return;
    try {
      await decide({
        id: selected.id,
        decision,
        approved_technician_id: techId ? Number(techId) : null,
        decline_reason: decision === 'declined' ? declineReason : null,
        decided_by: getUserId(),
      }).unwrap();
      setMessage(decision === 'approved' ? 'Estimate approved — repair unlocked.' : 'Estimate declined.');
      setSelected(null);
      refetch();
    } catch (e) {
      setMessage(e?.data?.message || e?.message || 'Decision failed');
    }
  };

  const parts = selected?.parts_snapshot?.lines || [];

  return (
    <div className="maintenance-container-maintenance">
      <div className="maintenance-header-maintenance">
        <h1>Workshop Approvals</h1>
        <p>Approve or decline workshop estimates before repair. You can change the repair technician.</p>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button
          type="button"
          className={tab === 'pending' ? 'maintenance-button-primary-maintenance' : 'maintenance-button-secondary-maintenance'}
          onClick={() => setTab('pending')}
        >
          Pending
        </button>
        <button
          type="button"
          className={tab === 'history' ? 'maintenance-button-primary-maintenance' : 'maintenance-button-secondary-maintenance'}
          onClick={() => setTab('history')}
        >
          History
        </button>
      </div>

      {message ? <div className="maintenance-feedback-maintenance success">{message}</div> : null}

      <div className="maintenance-table-wrapper-maintenance">
        <table className="maintenance-table-maintenance">
          <thead>
            <tr>
              <th>ID</th>
              <th>Job</th>
              <th>Incident</th>
              <th>Estimate tech</th>
              <th>Total</th>
              <th>Status</th>
              <th>Submitted</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={8}>Loading…</td></tr>
            ) : list.length === 0 ? (
              <tr><td colSpan={8}>No {tab} estimates</td></tr>
            ) : (
              list.map((row) => (
                <tr key={row.id}>
                  <td>#{row.id}</td>
                  <td>#{row.maintenance_id}</td>
                  <td>{row.incident_id || row.m_incident_id || '—'}</td>
                  <td>{row.estimated_technician_name || row.estimated_technician_id || '—'}</td>
                  <td>{Number(row.estimate_total || 0).toFixed(2)}</td>
                  <td>{row.status}</td>
                  <td>{row.submitted_at ? String(row.submitted_at).slice(0, 16) : '—'}</td>
                  <td>
                    {row.status === 'pending' ? (
                      <button type="button" className="maintenance-button-primary-maintenance" onClick={() => openDecide(row)}>
                        Review
                      </button>
                    ) : (
                      <span>{row.approved_technician_name || row.decided_by_name || '—'}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected ? (
        <div className="accidentreports-modal-overlay" role="presentation">
          <div className="accidentreports-modal-content" role="dialog" aria-modal="true" style={{ maxWidth: 560 }}>
            <h2>Estimate #{selected.id}</h2>
            <p>Job #{selected.maintenance_id} · Incident {selected.incident_id || selected.m_incident_id || '—'}</p>
            <p><strong>Total:</strong> {Number(selected.estimate_total || 0).toFixed(2)}</p>
            {parts.length ? (
              <ul>
                {parts.map((p, i) => (
                  <li key={i}>
                    {p.item_name || `Item ${p.inventory_item_id || i + 1}`} × {p.qty} @ {p.unit_price}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No part lines in snapshot (loss value may be on Doc A).</p>
            )}
            <div className="accidentreports-form-group">
              <label htmlFor="apr-tech">Repair technician</label>
              <select
                id="apr-tech"
                value={techId}
                onChange={(e) => setTechId(e.target.value)}
                className="accidentreports-form-select"
              >
                <option value="">Select technician</option>
                {(Array.isArray(technicians) ? technicians : []).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div className="accidentreports-form-group">
              <label htmlFor="apr-decline">Decline reason (if declining)</label>
              <textarea
                id="apr-decline"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                className="accidentreports-form-textarea"
                rows={3}
              />
            </div>
            <div className="accidentreports-form-actions">
              <button type="button" className="accidentreports-button-secondary" onClick={() => setSelected(null)} disabled={deciding}>
                Cancel
              </button>
              <button type="button" className="accidentreports-button-secondary" onClick={() => handleDecide('declined')} disabled={deciding}>
                Decline
              </button>
              <button type="button" className="accidentreports-button-primary" onClick={() => handleDecide('approved')} disabled={deciding || !techId}>
                Approve for repair
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
