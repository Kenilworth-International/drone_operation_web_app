export function formatDate(dateString) {
  if (!dateString) return 'N/A';
  try {
    if (typeof dateString === 'string') {
      if (dateString.match(/^\d{4}-\d{2}-\d{2}/)) {
        return dateString.split('T')[0];
      }
      const date = new Date(dateString);
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleDateString();
      }
    }
    return String(dateString);
  } catch {
    return String(dateString);
  }
}

export function formatTime(timeString) {
  if (!timeString) return 'N/A';
  const value = String(timeString);
  return value.length >= 5 ? value.slice(0, 5) : value;
}

/** Preferred: use workflow_stage from API; fall back for older rows. */
export function getWorkflowStage(report) {
  if (report?.workflow_stage) return report.workflow_stage;
  if (report?.action === 'd') return 'declined';
  if (report?.action === 'r' || report?.maintenanceId || report?.maintenance_id) return 'in_repair';
  if (report?.approved_at || report?.approved_by) return 'approved';
  const inv = report?.investigation_status || 'n';
  if (inv === 'v' || inv === 'c') return 'review';
  if (inv === 'i' || Number(report?.investigation_required) === 1) return 'investigating';
  return 'pending';
}

export function getInquiryInfo(report) {
  const id = report?.hr_investigation_id != null ? Number(report.hr_investigation_id) : null;
  if (!id) return null;
  const status = report.hr_investigation_status || 'open';
  return {
    id,
    status,
    label: `Inquiry #${id}`,
    statusLabel: status === 'completed' ? 'completed' : status === 'closed' ? 'closed' : 'open',
  };
}

export function hasOpenInquiry(report) {
  if (report?.has_open_inquiry) return true;
  const id = report?.hr_investigation_id;
  if (id == null || id === '') return false;
  return report?.hr_investigation_status !== 'closed';
}

export function getActionStatus(report) {
  const stage = getWorkflowStage(report);
  const maintenanceId = report?.maintenance_id || report?.maintenanceId;
  const inquiry = getInquiryInfo(report);

  // Prefer inquiry label when case is open and incident not declined/repaired yet
  if (inquiry && (stage === 'pending' || stage === 'investigating' || stage === 'review')) {
    const suffix = inquiry.statusLabel === 'completed' ? ' · done' : '';
    return { key: 'investigating', label: `Inquiry #${inquiry.id}${suffix}` };
  }

  switch (stage) {
    case 'declined':
      return { key: 'declined', label: 'Declined' };
    case 'investigating':
      return { key: 'investigating', label: inquiry ? `Inquiry #${inquiry.id}` : 'Investigating' };
    case 'review':
      return { key: 'review', label: inquiry ? `Review · #${inquiry.id}` : 'Review' };
    case 'approved':
      return {
        key: 'approved',
        label: inquiry ? `Approved · #${inquiry.id}` : 'Approved',
      };
    case 'in_repair':
      return {
        key: 'repair',
        label: maintenanceId
          ? `Repair #${maintenanceId}${inquiry ? ` · #${inquiry.id}` : ''}`
          : (inquiry ? `Repair · #${inquiry.id}` : 'In repair'),
      };
    default:
      return { key: 'pending', label: 'Pending' };
  }
}

export function getAvailableActions(report) {
  const stage = getWorkflowStage(report);
  const actions = [];

  if (stage === 'declined') {
    return actions;
  }

  const canRecommend = !hasOpenInquiry(report);

  // Fleet no longer runs investigation — recommend to HR instead (once)
  if (stage === 'pending' || stage === 'investigating' || stage === 'review') {
    actions.push('decline');
    if (canRecommend) actions.push('recommend_investigation');
    actions.push('approve');
  } else if (stage === 'approved' || stage === 'in_repair') {
    if (canRecommend) actions.push('recommend_investigation');
  }

  return actions;
}

export function getEquipmentLabel(report) {
  const items = report?.equipment_items;
  if (Array.isArray(items) && items.length) {
    return items
      .map((item) => {
        const name = item.label || item.item_name || item.item_code || `Item #${item.id}`;
        const serial = item.device_serial || item.deviceSerial;
        return serial ? `${name} (${serial})` : name;
      })
      .join(', ');
  }
  return report?.equipment_type_name || 'N/A';
}
