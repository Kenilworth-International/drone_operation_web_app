import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bars } from 'react-loader-spinner';
import '../../../styles/attendanceDayView.css';
import '../../../styles/hrmDashboard.css';
import {
  useAcceptHrLieuLeaveMutation,
  useGetHrAttendanceDayViewQuery,
} from '../../../api/services NodeJs/hrLeaveApi';
import { useGetEmpDepartmentsQuery } from '../../../api/services NodeJs/empOrgStructureApi';
import { useGetWorkLocationsQuery } from '../../../api/services NodeJs/jdManagementApi';
import {
  attendanceDayStatusLabel,
  attendanceLocationCaption,
  autoReasonLabel,
  humanizeToken,
  leaveStatusLabel,
  lieuStatusLabel,
  locationValidLabel,
  nopayDayLabel,
  nopayDayHint,
  requestModeLabel,
} from '../../../utils/hrStatusLabels';
import HrmDashboardBreakdownModal from '../dashboard/HrmDashboardBreakdownModal';
import { getEmployeeDisplayName } from '../employeeProfile/employeeProfileUtils';
import { useConfirmDialog } from '../../../components/ConfirmDialog';

const ATT_DAY_KPI_COLUMNS = [
  { key: 'empNo', label: 'Emp No' },
  { key: 'employeeName', label: 'Name' },
  { key: 'department', label: 'Department' },
  { key: 'designation', label: 'Designation' },
  { key: 'status', label: 'Status' },
  { key: 'detail', label: 'Detail' },
];

const ATT_DAY_KPIS = [
  { id: 'total', label: 'Total', tone: '', summaryKey: 'totalEmployees' },
  { id: 'attended', label: 'Attended', tone: 'ok', summaryKey: 'attendedCount' },
  { id: 'completed', label: 'Completed', tone: 'ok', summaryKey: 'completedCount' },
  { id: 'not_marked', label: 'Not marked', tone: 'warn', summaryKey: 'notMarkedCount' },
  { id: 'pending_leave', label: 'Pending leave', tone: 'pending', summaryKey: 'pendingLeaveCount' },
  { id: 'auto_short_leave', label: 'Auto short leave', tone: 'info', summaryKey: 'autoShortLeaveCount' },
  { id: 'nopay', label: 'No pay', tone: 'danger', summaryKey: 'nopayCount' },
];

function matchesAttDayKpi(row, kpiId) {
  switch (kpiId) {
    case 'total':
      return true;
    case 'attended':
      return row.attendanceStatus !== 'not_marked';
    case 'completed':
      return row.attendanceStatus === 'completed';
    case 'not_marked':
      return row.attendanceStatus === 'not_marked';
    case 'pending_leave':
      return Array.isArray(row.pendingLeaves) && row.pendingLeaves.length > 0;
    case 'auto_short_leave':
      return Array.isArray(row.autoShortLeaves) && row.autoShortLeaves.length > 0;
    case 'nopay':
      return Boolean(row.attendance?.nopay);
    default:
      return false;
  }
}

function employeeBreakdownBase(row) {
  return {
    employeeId: row.employeeId,
    empNo: row.empNo || '—',
    employeeName: getEmployeeDisplayName(row, '—'),
    department: row.department || row.departmentName || row.emp_dept_name || '—',
    designation:
      row.designation || row.jobRole || row.employeeJobRoleName || row.employeeJobRole || '—',
    status: attendanceDayStatusLabel(row.attendanceStatus),
  };
}

function buildAttDayKpiBreakdown(employees, kpiId, dateKey) {
  const kpi = ATT_DAY_KPIS.find((item) => item.id === kpiId) || ATT_DAY_KPIS[0];
  const matched = (employees || []).filter((row) => matchesAttDayKpi(row, kpi.id));
  let rows;

  // Pending / auto short leave KPIs count leave records, not unique employees.
  if (kpi.id === 'pending_leave') {
    rows = matched.flatMap((row) =>
      (row.pendingLeaves || []).map((leave) => ({
        ...employeeBreakdownBase(row),
        status: leaveStatusLabel(leave.status) || 'Pending',
        detail: leave.leaveType || leave.type || leave.leave_type || 'Leave',
      })),
    );
  } else if (kpi.id === 'auto_short_leave') {
    rows = matched.flatMap((row) =>
      (row.autoShortLeaves || []).map((leave) => ({
        ...employeeBreakdownBase(row),
        status: leaveStatusLabel(leave.status) || 'Auto short leave',
        detail: autoReasonLabel(leave.reason || leave.autoReason) || leave.leaveType || 'Short leave',
      })),
    );
  } else {
    rows = matched.map((row) => {
      let detail = '—';
      if (kpi.id === 'nopay') {
        detail = nopayDayLabel(row.attendance?.nopayReason) || 'No pay';
      } else if (row.attendance?.markIn || row.attendance?.mark_in) {
        const markIn = row.attendance.markIn || row.attendance.mark_in || '—';
        const markOut = row.attendance.markOut || row.attendance.mark_out || '—';
        detail = `${markIn} → ${markOut}`;
      }
      return {
        ...employeeBreakdownBase(row),
        detail,
      };
    });
  }

  return {
    metric: kpi.id,
    title: kpi.label,
    description: `${kpi.label} for ${dateKey}`,
    columns: ATT_DAY_KPI_COLUMNS,
    rows,
    total: rows.length,
    truncated: false,
    wide: true,
    dense: true,
    period: { periodType: 'day', periodKey: dateKey },
  };
}

const toIsoDate = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDateHeading = (dateKey) => {
  const parsed = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

const formatTime = (value) => {
  if (!value) return '';
  const raw = String(value).replace(' ', 'T');
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return String(value).slice(11, 16) || '';
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

function parseMarkInTimestamp(row) {
  const markIn = row?.attendance?.markIn || row?.attendance?.mark_in;
  if (!markIn) return null;
  const parsed = new Date(String(markIn).replace(' ', 'T'));
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

function isWfhLeaveRow(lr) {
  const code = String(lr?.leaveTypeCode || lr?.leave_type_code || '').toLowerCase();
  return code === 'work_from_home' || code === 'wfh';
}

/** Compact location badge for the employee list (Office / WFH / Outside). */
function getAttendanceLocationIndicator(row) {
  const leaves = Array.isArray(row?.leaveRequests) ? row.leaveRequests : [];
  const hasWfh = leaves.some((lr) => {
    if (!isWfhLeaveRow(lr)) return false;
    const status = String(lr.currentStatus || lr.current_status || '').toLowerCase();
    return status === 'approved' || status === 'pending_l1' || status === 'pending_l2';
  });
  if (hasWfh) {
    const approved = leaves.some(
      (lr) => isWfhLeaveRow(lr) && String(lr.currentStatus || lr.current_status || '').toLowerCase() === 'approved',
    );
    return {
      key: 'wfh',
      label: approved ? 'WFH' : 'WFH pending',
      title: approved ? 'Work from home leave for this day' : 'Work from home leave pending approval',
    };
  }

  const att = row?.attendance;
  if (!att?.markIn && !att?.mark_in) {
    if (row?.workLocation) {
      return {
        key: 'assigned',
        label: String(row.workLocation).length > 18
          ? `${String(row.workLocation).slice(0, 17)}…`
          : String(row.workLocation),
        title: `Assigned work location: ${row.workLocation}`,
      };
    }
    return null;
  }

  const valid = att.markInLocationValid;
  if (valid != null && valid !== '') {
    if (Number(valid) === 1) {
      return {
        key: 'office',
        label: 'Office',
        title: locationValidLabel(valid),
      };
    }
    const meters = Number(att.markInDistanceMeters);
    const distanceLabel = Number.isFinite(meters)
      ? (meters >= 1000
        ? `${(meters / 1000).toFixed(1)} km off`
        : `${Math.round(meters)} m off`)
      : null;
    return {
      key: 'outside',
      label: distanceLabel || 'Off-site',
      title: locationValidLabel(valid),
    };
  }

  const hasCoords =
    att.markInLatitude != null
    && att.markInLongitude != null
    && att.markInLatitude !== ''
    && att.markInLongitude !== '';
  if (hasCoords) {
    return { key: 'gps', label: 'GPS', title: 'Mark-in GPS recorded (geofence not checked)' };
  }

  if (row?.workLocation) {
    return {
      key: 'assigned',
      label: String(row.workLocation).length > 18
        ? `${String(row.workLocation).slice(0, 17)}…`
        : String(row.workLocation),
      title: `Assigned work location: ${row.workLocation}`,
    };
  }

  return null;
}

/** KPI card tone for employee list styling (matches att-day-kpi--* colors). */
function getEmployeeListTone(row) {
  if (row.attendance?.nopay) return 'danger';
  if (Array.isArray(row.autoShortLeaves) && row.autoShortLeaves.length) return 'info';
  if (Array.isArray(row.pendingLeaves) && row.pendingLeaves.length) return 'pending';
  if (row.attendanceStatus === 'completed') return 'ok';
  if (row.attendanceStatus === 'in_progress') return 'ok';
  if (row.attendanceStatus !== 'not_marked') return 'ok';
  return 'warn';
}

function sortEmployeesForDayList(rows) {
  return [...(rows || [])].sort((a, b) => {
    const aMarked = a.attendanceStatus !== 'not_marked';
    const bMarked = b.attendanceStatus !== 'not_marked';
    if (aMarked && !bMarked) return -1;
    if (!aMarked && bMarked) return 1;
    if (aMarked && bMarked) {
      const aTime = parseMarkInTimestamp(a);
      const bTime = parseMarkInTimestamp(b);
      if (aTime != null && bTime != null && aTime !== bTime) return aTime - bTime;
      if (aTime != null && bTime == null) return -1;
      if (aTime == null && bTime != null) return 1;
    }
    return getEmployeeDisplayName(a, '').localeCompare(getEmployeeDisplayName(b, ''));
  });
}

const formatMinutes = (mins) => {
  const total = Math.max(0, Number(mins) || 0);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${m}m`;
};

const buildMapUrl = (lat, lng) => {
  if (lat == null || lng == null || lat === '' || lng === '') return '';
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return '';
  return `https://www.google.com/maps?q=${la},${ln}`;
};

const leaveTypeLabel = (lr) =>
  lr.leaveTypeName ||
  lr.leave_type_name ||
  humanizeToken(lr.leaveTypeCode || lr.leave_type_code) ||
  'Leave';

const statusTone = (row) => {
  const tone = getEmployeeListTone(row);
  if (tone === 'ok') {
    return row.attendanceStatus === 'completed' ? 'completed' : 'in-progress';
  }
  if (tone === 'warn') return 'absent';
  if (tone === 'info') return 'auto';
  if (tone === 'danger') return 'nopay';
  if (tone === 'pending') return 'pending';
  return 'neutral';
};

function DetailRow({ label, value, children, fullWidth = false }) {
  if (value == null && !children) return null;
  return (
    <div className={`att-day-detail-row${fullWidth ? ' att-day-detail-row--full' : ''}`}>
      <span className="att-day-detail-label">{label}</span>
      <span className="att-day-detail-value">{children || value}</span>
    </div>
  );
}

function MarkPointCard({ title, time, locationValid, lat, lng, distanceMeters }) {
  const formatted = formatTime(time);
  const mapUrl = buildMapUrl(lat, lng);
  const locLabel = attendanceLocationCaption({ locationValid, lat, lng, distanceMeters });

  return (
    <div className="att-day-mark-card">
      <div className="att-day-mark-card-title">{title}</div>
      <div className="att-day-mark-card-time">{formatted || '—'}</div>
      {formatted ? (
        <>
          <div className="att-day-mark-card-loc">{locationValidLabel(locationValid)}</div>
          {locLabel !== 'Not checked' ? (
            mapUrl ? (
              <a className="att-day-mark-card-link" href={mapUrl} target="_blank" rel="noreferrer">
                {locLabel}
              </a>
            ) : (
              <div className="att-day-mark-card-meta">{locLabel}</div>
            )
          ) : null}
        </>
      ) : (
        <div className="att-day-mark-card-meta att-day-muted">Not recorded</div>
      )}
    </div>
  );
}

function LeaveRequestCard({ leave }) {
  const auto = Number(leave.autoGenerated || leave.auto_generated) === 1;
  const mode = leave.requestMode || leave.request_mode;
  const session = leave.halfDaySession || leave.half_day_session;
  const minutes = leave.shortLeaveMinutes ?? leave.short_leave_minutes;
  const status = leave.currentStatus || leave.current_status;

  return (
    <article className={`att-day-leave-card${auto ? ' att-day-leave-card--auto' : ''}`}>
      <div className="att-day-leave-card-head">
        <strong>{leaveTypeLabel(leave)}</strong>
        <span className={`att-day-status-pill att-day-status-pill--${String(status || '').toLowerCase()}`}>
          {auto ? 'Automatic' : leaveStatusLabel(status)}
        </span>
      </div>
      <div className="att-day-leave-card-grid">
        {mode ? <DetailRow label="Mode" value={requestModeLabel(mode)} /> : null}
        {session ? <DetailRow label="Session" value={humanizeToken(session)} /> : null}
        {minutes ? <DetailRow label="Duration" value={`${minutes} minutes`} /> : null}
        {auto && (leave.autoReason || leave.auto_reason) ? (
          <DetailRow label="Reason" value={autoReasonLabel(leave.autoReason || leave.auto_reason)} />
        ) : null}
        {leave.level1ApproverName || leave.level1_approver_name ? (
          <DetailRow label="Reporting officer" value={leave.level1ApproverName || leave.level1_approver_name} />
        ) : null}
        {leave.level2ApproverName || leave.level2_approver_name ? (
          <DetailRow label="HOD" value={leave.level2ApproverName || leave.level2_approver_name} />
        ) : null}
        {(leave.reason || leave.reason_text) ? (
          <DetailRow label="Note" value={leave.reason || leave.reason_text} fullWidth />
        ) : null}
      </div>
    </article>
  );
}

function EmployeeDetailPanel({
  row,
  selectedDate,
  isNonWorkingDay,
  policy,
  acceptingKey,
  onAcceptLieu,
}) {
  if (!row) {
    return (
      <div className="att-day-detail-empty">
        <h3>Select an employee</h3>
        <p>Choose someone from the list to view attendance and leave details for the selected date.</p>
      </div>
    );
  }

  const att = row.attendance;
  const ctx = row.leaveContext;
  const leaveRequests = row.leaveRequests || [];
  const lateDeparture = row.lateDeparture;
  const requiredMinutes = Number(ctx?.requiredDailyMinutes ?? policy?.requiredDailyMinutes ?? 570);

  return (
    <div className="att-day-detail-panel">
      <header className="att-day-detail-header">
        <div>
          <h3 className="att-day-detail-name">{getEmployeeDisplayName(row)}</h3>
          <p className="att-day-detail-meta">
            {row.empNo || '—'} · {row.department || '—'}
            {row.designation ? ` · ${row.designation}` : ''}
          </p>
          {row.workLocation ? (
            <p className="att-day-detail-submeta">Work location: {row.workLocation}</p>
          ) : null}
        </div>
        <span className={`att-day-status-pill att-day-status-pill--${row.attendanceStatus}`}>
          {attendanceDayStatusLabel(row.attendanceStatus)}
        </span>
      </header>

      <section className="att-day-detail-section">
        <h4>Attendance</h4>
        <div className="att-day-mark-grid">
          <MarkPointCard
            title="Mark in"
            time={att?.markIn}
            locationValid={att?.markInLocationValid}
            lat={att?.markInLatitude}
            lng={att?.markInLongitude}
            distanceMeters={att?.markInDistanceMeters}
          />
          <MarkPointCard
            title="Mark out"
            time={att?.markOut}
            locationValid={att?.markOutLocationValid}
            lat={att?.markOutLatitude}
            lng={att?.markOutLongitude}
            distanceMeters={att?.markOutDistanceMeters}
          />
        </div>
        <div className="att-day-detail-stats">
          <div className="att-day-stat-chip">
            <span>Worked</span>
            <strong>{att ? formatMinutes(att.workingMinutes) : '—'}</strong>
          </div>
          <div className="att-day-stat-chip">
            <span>Required</span>
            <strong>{formatMinutes(requiredMinutes)}</strong>
          </div>
          {att?.lateMinutes != null ? (
            <div className="att-day-stat-chip att-day-stat-chip--warn">
              <span>Late</span>
              <strong>{formatMinutes(att.lateMinutes)}</strong>
            </div>
          ) : null}
          {att?.shortfallMinutes != null ? (
            <div className="att-day-stat-chip att-day-stat-chip--warn">
              <span>Shortfall</span>
              <strong>{formatMinutes(att.shortfallMinutes)}</strong>
            </div>
          ) : null}
          {att?.weeklyGraceUsed ? (
            <div className="att-day-stat-chip att-day-stat-chip--info">
              <span>Weekly grace</span>
              <strong>Used</strong>
            </div>
          ) : null}
          {att?.payStatus && att.payStatus !== 'paid' ? (
            <div className="att-day-stat-chip att-day-stat-chip--danger">
              <span>Pay</span>
              <strong>{humanizeToken(att.payStatus)}</strong>
            </div>
          ) : null}
        </div>
        {att?.nopay ? (
          <div className="att-day-alert att-day-alert--danger">
            <strong>{nopayDayLabel(att.nopayReason)}</strong>
            <p>{nopayDayHint(att.nopayReason)}</p>
          </div>
        ) : null}
        {att?.autoShortLeave ? (
          <div className="att-day-alert att-day-alert--info">
            <strong>Automatic short leave applied</strong>
            <p>
              {typeof att.autoShortLeave === 'string'
                ? autoReasonLabel(att.autoShortLeave)
                : autoReasonLabel(att.autoShortLeave.autoReason || att.autoShortLeave.auto_reason) ||
                  'Recorded from attendance policy.'}
            </p>
          </div>
        ) : null}
      </section>

      {ctx?.hasApprovedLeave ? (
        <section className="att-day-detail-section">
          <h4>Approved leave context</h4>
          <div className="att-day-context-card">
            <p>{ctx.warningMessage || 'Approved leave affects attendance requirements for this day.'}</p>
            <div className="att-day-detail-grid">
              {ctx.requestMode ? <DetailRow label="Mode" value={requestModeLabel(ctx.requestMode)} /> : null}
              {ctx.halfDaySession ? <DetailRow label="Session" value={humanizeToken(ctx.halfDaySession)} /> : null}
              {ctx.shortLeaveMinutes ? <DetailRow label="Short leave" value={`${ctx.shortLeaveMinutes} min`} /> : null}
              {ctx.expectedMarkInTime ? <DetailRow label="May arrive by" value={ctx.expectedMarkInTime} /> : null}
              {ctx.expectedMarkOutTime ? <DetailRow label="May leave by" value={ctx.expectedMarkOutTime} /> : null}
              {ctx.lateAllowanceMinutes ? (
                <DetailRow label="Late allowance" value={`${ctx.lateAllowanceMinutes} min`} />
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <section className="att-day-detail-section">
        <h4>Leave records ({leaveRequests.length})</h4>
        {leaveRequests.length === 0 ? (
          <p className="att-day-muted">No leave requests linked to this date.</p>
        ) : (
          <div className="att-day-leave-list">
            {leaveRequests.map((leave) => (
              <LeaveRequestCard key={leave.id || `${leave.leaveTypeCode}-${leave.currentStatus}`} leave={leave} />
            ))}
          </div>
        )}
      </section>

      {lateDeparture ? (
        <section className="att-day-detail-section">
          <h4>Late stay request</h4>
          <div className="att-day-context-card">
            <div className="att-day-detail-grid">
              <DetailRow
                label="Status"
                value={humanizeToken(lateDeparture.current_status || lateDeparture.status)}
              />
              {lateDeparture.requested_departure_time || lateDeparture.requestedDepartureTime ? (
                <DetailRow
                  label="Requested until"
                  value={formatTime(lateDeparture.requested_departure_time || lateDeparture.requestedDepartureTime)}
                />
              ) : null}
              {lateDeparture.reason ? <DetailRow label="Reason" value={lateDeparture.reason} /> : null}
            </div>
          </div>
        </section>
      ) : null}

      {isNonWorkingDay ? (
        <section className="att-day-detail-section">
          <h4>Lieu leave</h4>
          {row.lieuLeaveAvailable ? (
            <div className="att-day-context-card">
              <DetailRow label="Available balance" value={`${Number(row.lieuBalance || 0)} day(s)`} />
              {row.lieuAccrual ? (
                <>
                  <DetailRow label="Accrued this day" value={`+${row.lieuAccrual.dayUnit} day`} />
                  <DetailRow label="Status" value={lieuStatusLabel(row.lieuAccrual.status)} />
                  {row.lieuAccrual.expiresAt ? (
                    <DetailRow label="Expires" value={row.lieuAccrual.expiresAt} />
                  ) : null}
                </>
              ) : row.canAcceptLieu ? (
                <div className="att-day-lieu-actions">
                  <button
                    type="button"
                    className="att-day-btn att-day-btn-primary"
                    disabled={acceptingKey === `${row.employeeId}-0.5`}
                    onClick={() => onAcceptLieu(row.employeeId, 0.5)}
                  >
                    Accept 0.5 day
                  </button>
                  <button
                    type="button"
                    className="att-day-btn att-day-btn-primary"
                    disabled={acceptingKey === `${row.employeeId}-1`}
                    onClick={() => onAcceptLieu(row.employeeId, 1)}
                  >
                    Accept 1 day
                  </button>
                </div>
              ) : (
                <p className="att-day-muted">No lieu accrual for this date yet.</p>
              )}
            </div>
          ) : (
            <p className="att-day-muted">Lieu leave is not enabled for this employee.</p>
          )}
        </section>
      ) : null}
    </div>
  );
}

export default function AttendanceDayView() {
  const [selectedDate, setSelectedDate] = useState(toIsoDate());
  const [search, setSearch] = useState('');
  const [departmentCode, setDepartmentCode] = useState('');
  const [workLocationCode, setWorkLocationCode] = useState('');
  const [acceptingKey, setAcceptingKey] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [breakdownData, setBreakdownData] = useState(null);
  const [askConfirm, confirmDialog] = useConfirmDialog();

  const { data: departmentsData } = useGetEmpDepartmentsQuery();
  const { data: workLocationsData } = useGetWorkLocationsQuery();

  const departments = useMemo(() => {
    const list = Array.isArray(departmentsData)
      ? departmentsData
      : Array.isArray(departmentsData?.data)
        ? departmentsData.data
        : [];
    return [...list].sort((a, b) =>
      String(a.department_name || a.dept_code || '').localeCompare(
        String(b.department_name || b.dept_code || ''),
      ),
    );
  }, [departmentsData]);

  const workLocations = useMemo(() => {
    const list = Array.isArray(workLocationsData)
      ? workLocationsData
      : Array.isArray(workLocationsData?.data)
        ? workLocationsData.data
        : [];
    return [...list].sort((a, b) =>
      String(a.locationName || a.locationCode || '').localeCompare(
        String(b.locationName || b.locationCode || ''),
      ),
    );
  }, [workLocationsData]);

  const { data: response, isFetching, refetch } = useGetHrAttendanceDayViewQuery({
    date: selectedDate,
    search: search.trim() || undefined,
    departmentCode: departmentCode || undefined,
    workLocation: workLocationCode || undefined,
  });
  const [acceptLieuLeave] = useAcceptHrLieuLeaveMutation();

  const payload = response?.data?.data || response?.data || response || null;
  const employees = payload?.employees || [];
  const sortedEmployees = useMemo(() => sortEmployeesForDayList(employees), [employees]);
  const summary = payload?.summary || {};
  const policy = payload?.policy || {};
  const holiday = payload?.holiday;
  const isNonWorkingDay = Boolean(payload?.isNonWorkingDay);

  const dayBanner = useMemo(() => {
    if (payload?.isHoliday && holiday?.name) return `Holiday — ${holiday.name}`;
    if (payload?.isWeekend) return 'Weekend';
    return 'Regular working day';
  }, [payload, holiday]);

  const selectedRow = useMemo(
    () => employees.find((row) => Number(row.employeeId) === Number(selectedEmployeeId)) || null,
    [employees, selectedEmployeeId],
  );

  useEffect(() => {
    if (!sortedEmployees.length) {
      setSelectedEmployeeId(null);
      return;
    }
    const stillVisible = sortedEmployees.some(
      (row) => Number(row.employeeId) === Number(selectedEmployeeId),
    );
    if (!stillVisible) {
      setSelectedEmployeeId(sortedEmployees[0].employeeId);
    }
  }, [sortedEmployees, selectedEmployeeId]);

  const shiftDate = (deltaDays) => {
    const parsed = new Date(`${selectedDate}T12:00:00`);
    if (Number.isNaN(parsed.getTime())) return;
    parsed.setDate(parsed.getDate() + deltaDays);
    setSelectedDate(toIsoDate(parsed));
  };

  const handleAcceptLieu = async (employeeId, dayUnit) => {
    const key = `${employeeId}-${dayUnit}`;
    setAcceptingKey(key);
    try {
      await acceptLieuLeave({
        employeeId,
        workDate: selectedDate,
        dayUnit,
      }).unwrap();
      await refetch();
    } catch (error) {
      await askConfirm({
        title: 'Could not accept lieu leave',
        message: error?.data?.message || error?.message || 'Could not accept lieu leave',
        tone: 'danger',
        alertOnly: true,
      });
    } finally {
      setAcceptingKey('');
    }
  };

  const openKpiBreakdown = useCallback((kpiId) => {
    setBreakdownData(buildAttDayKpiBreakdown(employees, kpiId, selectedDate));
    setBreakdownOpen(true);
  }, [employees, selectedDate]);

  const closeKpiBreakdown = useCallback(() => {
    setBreakdownOpen(false);
    setBreakdownData(null);
  }, []);

  return (
    <div className="att-day-view">
      <div className="att-day-hero">
        <div className="att-day-hero-top">
          <div className="att-day-date-nav">
            <button type="button" className="att-day-nav-btn" onClick={() => shiftDate(-1)} aria-label="Previous day">
              ‹
            </button>
            <div className="att-day-date-block">
              <span className="att-day-date-trigger">{formatDateHeading(selectedDate)}</span>
              <input
                type="date"
                className="att-day-date-input-hidden"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || toIsoDate())}
                aria-label="Choose attendance date"
              />
            </div>
            <button type="button" className="att-day-nav-btn" onClick={() => shiftDate(1)} aria-label="Next day">
              ›
            </button>
          </div>
          <span className="att-day-daytype">{dayBanner}</span>
        </div>

        <div className="att-day-toolbar">
          <label className="att-day-filter-field">
            <span>Department</span>
            <select
              value={departmentCode}
              onChange={(e) => setDepartmentCode(e.target.value)}
              aria-label="Filter by department"
            >
              <option value="">All departments</option>
              {departments.map((dept) => {
                const value = String(dept.dept_code || dept.id || '').trim();
                if (!value) return null;
                return (
                  <option key={dept.id || value} value={value}>
                    {dept.department_name || dept.dept_code || `Department ${dept.id}`}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="att-day-filter-field">
            <span>Work location</span>
            <select
              value={workLocationCode}
              onChange={(e) => setWorkLocationCode(e.target.value)}
              aria-label="Filter by work location"
            >
              <option value="">All locations</option>
              {workLocations.map((loc) => {
                const value = String(loc.locationCode || '').trim();
                if (!value) return null;
                return (
                  <option key={loc.id || value} value={value}>
                    {loc.locationName || loc.locationCode}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="att-day-search-field att-day-search-field--toolbar">
            <span>Search employee</span>
            <input
              type="text"
              placeholder="Name, EMP no, designation..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>

        <div className="att-day-kpi-grid">
          {ATT_DAY_KPIS.map((kpi) => {
            const value = summary[kpi.summaryKey];
            const display = value ?? (kpi.id === 'total' ? employees.length : 0);
            return (
              <button
                key={kpi.id}
                type="button"
                className={`att-day-kpi${kpi.tone ? ` att-day-kpi--${kpi.tone}` : ''} att-day-kpi--clickable`}
                onClick={() => openKpiBreakdown(kpi.id)}
                title={`View ${kpi.label.toLowerCase()} details`}
              >
                <span>{kpi.label}</span>
                <strong>{display}</strong>
              </button>
            );
          })}
        </div>

        <p className="att-day-policy-note">
          Mark-in {policy.markInWindow?.start || '08:00'}–{policy.markInWindow?.end || '08:15'} · Mark-out from{' '}
          {policy.markOutFrom || '17:30'} · Required {policy.requiredDailyMinutes || 570} min · Weekly grace{' '}
          {policy.weeklyGraceAllowance || 2}/week · Short leave {policy.shortLeaveMonthlyCap || 4}/month
          {isNonWorkingDay
            ? ` · Lieu leave max ${policy.lieuLeaveMonthlyCap || 2}/month, valid ${policy.lieuLeaveValidityDays || 30} days`
            : ''}
        </p>
      </div>

      {isFetching ? (
        <div className="att-day-loading" aria-busy="true" aria-live="polite">
          <Bars height="48" width="48" color="#004b71" visible />
        </div>
      ) : (
        <div className="att-day-split">
          <aside className="att-day-employee-list" aria-label="Employees for selected date">
            {sortedEmployees.length === 0 ? (
              <div className="att-day-empty">No employees found for this date.</div>
            ) : (
              sortedEmployees.map((row) => {
                const listTone = getEmployeeListTone(row);
                const dotTone = statusTone(row);
                const leaveCount = (row.leaveRequests || []).length;
                const isSelected = Number(row.employeeId) === Number(selectedEmployeeId);
                const markInLabel = formatTime(row.attendance?.markIn || row.attendance?.mark_in);
                const arrivedToday = row.attendanceStatus !== 'not_marked';
                const locationIndicator = getAttendanceLocationIndicator(row);

                return (
                  <button
                    key={row.employeeId}
                    type="button"
                    className={`att-day-employee-item att-day-employee-item--${listTone}${
                      isSelected ? ' att-day-employee-item--active' : ''
                    }`}
                    onClick={() => setSelectedEmployeeId(row.employeeId)}
                  >
                    <span className={`att-day-employee-dot att-day-employee-dot--${dotTone}`} aria-hidden />
                    <span className="att-day-employee-item-body">
                      <span className="att-day-employee-item-name">{getEmployeeDisplayName(row)}</span>
                      <span className="att-day-employee-item-meta">
                        <span className="att-day-employee-item-meta-text">
                          {arrivedToday && markInLabel ? `${markInLabel} · ` : ''}
                          {row.empNo || '—'}
                          {' · '}
                          {row.attendanceStatus === 'completed'
                            ? 'Done'
                            : row.attendanceStatus === 'in_progress'
                              ? 'In'
                              : 'Not marked'}
                          {leaveCount ? ` · ${leaveCount} leave` : ''}
                        </span>
                        {locationIndicator ? (
                          <span
                            className={`att-day-loc-badge att-day-loc-badge--${locationIndicator.key}`}
                            title={locationIndicator.title}
                          >
                            {locationIndicator.label}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </aside>

          <EmployeeDetailPanel
            row={selectedRow}
            selectedDate={selectedDate}
            isNonWorkingDay={isNonWorkingDay}
            policy={policy}
            acceptingKey={acceptingKey}
            onAcceptLieu={handleAcceptLieu}
          />
        </div>
      )}

      <HrmDashboardBreakdownModal
        open={breakdownOpen}
        loading={false}
        error={null}
        data={breakdownData}
        onClose={closeKpiBreakdown}
      />
      {confirmDialog}
    </div>
  );
}
