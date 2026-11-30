import React from 'react';
import {
  FaBan,
  FaWrench,
  FaSearch,
  FaClipboardList,
  FaCheckCircle,
  FaFileAlt,
} from 'react-icons/fa';
import {
  formatDate,
  formatTime,
  getEquipmentLabel,
  getAvailableActions,
} from '../utils/formatters';
import StatusBadge from './StatusBadge';

function CellText({ value, className = '' }) {
  const text = value || '—';
  return (
    <span className={`accidentreports-cell-text ${className}`.trim()} title={text}>
      {text}
    </span>
  );
}

function stopRowClick(e) {
  e.stopPropagation();
}

export default function ReportsTable({
  reports,
  isLoading,
  error,
  totalCount,
  onView,
  onAction,
}) {
  return (
    <div className="accidentreports-table-wrapper">
      <table className="accidentreports-table">
        <thead>
          <tr>
            <th className="accidentreports-col-id">ID</th>
            <th className="accidentreports-col-when">When</th>
            <th>Pilot</th>
            <th>Incident</th>
            <th>Equipment</th>
            <th>Serial</th>
            <th className="accidentreports-col-status">Status</th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan="7" className="accidentreports-loading-cell">
                Loading incident reports…
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan="7" className="accidentreports-error-cell">
                Unable to load reports. Refresh the page and try again.
              </td>
            </tr>
          ) : reports.length > 0 ? (
            reports.map((report) => {
              const actions = getAvailableActions(report);
              const when = `${formatDate(report.date)} · ${formatTime(report.time)}`;
              const equipment = getEquipmentLabel(report);
              return (
                <tr
                  key={report.id}
                  className="accidentreports-row--clickable"
                  onClick={() => onView(report)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onView(report);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View details for incident #${report.id}`}
                >
                  <td className="accidentreports-col-id">
                    <span className="accidentreports-id-link">#{report.id}</span>
                  </td>
                  <td className="accidentreports-col-when">
                    <CellText value={when} className="accidentreports-cell-text--muted" />
                  </td>
                  <td><CellText value={report.pilot_name} /></td>
                  <td><CellText value={report.incident_type_name} /></td>
                  <td className="accidentreports-col-equip"><CellText value={equipment === 'N/A' ? null : equipment} /></td>
                  <td className="accidentreports-col-serial"><CellText value={report.device_serial} className="accidentreports-cell-text--mono" /></td>
                  <td className="accidentreports-col-status">
                    <div className="accidentreports-status-cell">
                      <StatusBadge report={report} />
                      {actions.length ? (
                        <div
                          className="accidentreports-row-actions"
                          role="group"
                          aria-label={`Actions for report ${report.id}`}
                          onClick={stopRowClick}
                        >
                          {actions.includes('decline') ? (
                            <button
                              type="button"
                              className="accidentreports-icon-btn accidentreports-icon-btn--danger"
                              onClick={() => onAction(report, 'decline')}
                              title="Decline"
                            >
                              <FaBan />
                            </button>
                          ) : null}
                          {actions.includes('recommend_investigation') ? (
                            <button
                              type="button"
                              className="accidentreports-icon-btn accidentreports-icon-btn--accent"
                              onClick={() => onAction(report, 'recommend_investigation')}
                              title="Open investigation case"
                            >
                              <FaSearch />
                            </button>
                          ) : null}
                          {actions.includes('start_investigation') ? (
                            <button
                              type="button"
                              className="accidentreports-icon-btn accidentreports-icon-btn--accent"
                              onClick={() => onAction(report, 'start_investigation')}
                              title="Start investigation"
                            >
                              <FaSearch />
                            </button>
                          ) : null}
                          {actions.includes('investigation_notes') ? (
                            <button
                              type="button"
                              className="accidentreports-icon-btn"
                              onClick={() => onAction(report, 'investigation_notes')}
                              title="Investigation notes"
                            >
                              <FaFileAlt />
                            </button>
                          ) : null}
                          {actions.includes('submit_review') ? (
                            <button
                              type="button"
                              className="accidentreports-icon-btn"
                              onClick={() => onAction(report, 'submit_review')}
                              title="Submit for review"
                            >
                              <FaClipboardList />
                            </button>
                          ) : null}
                          {actions.includes('complete_investigation') ? (
                            <button
                              type="button"
                              className="accidentreports-icon-btn accidentreports-icon-btn--ok"
                              onClick={() => onAction(report, 'complete_investigation')}
                              title="Complete investigation"
                            >
                              <FaCheckCircle />
                            </button>
                          ) : null}
                          {actions.includes('approve') ? (
                            <button
                              type="button"
                              className="accidentreports-icon-btn accidentreports-icon-btn--ok"
                              onClick={() => onAction(report, 'approve')}
                              title="Approve for technician"
                            >
                              <FaWrench />
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan="7" className="accidentreports-empty-cell">
                No incident reports found
                {totalCount > 0 ? ` (${totalCount} hidden by search/filters)` : ''}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
