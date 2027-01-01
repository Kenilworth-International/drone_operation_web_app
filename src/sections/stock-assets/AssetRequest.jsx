import React, { useEffect, useMemo, useState } from 'react';
import { FaEye, FaPlus } from 'react-icons/fa';
import {
  useCreateCentralStoreRequestMutation,
  useGetCentralStoreRequestQuery,
  useGetCentralStoreRequestsQuery,
} from '../../api/services NodeJs/centralProcurementApi';
import {
  useGetMainCategoriesQuery,
  useGetSubCategoriesQuery,
  useGetInventoryItemsQuery,
} from '../../api/services NodeJs/stockAssetsApi';
import { useGetEmpDepartmentsQuery } from '../../api/services NodeJs/empOrgStructureApi';
import { useGetAllEmployeeRegistrationsQuery } from '../../api/services NodeJs/jdManagementApi';
import {
  getEmployeeDisplayName,
  isSeniorManagementCategory,
} from '../hr&admin/employeeProfile/employeeProfileUtils';
import {
  AdminModal,
  AdminPageHeader,
  AdminPanel,
  AdminStatGrid,
  AdminToolbar,
} from './shell/AdminStockShell';

const EMPTY_LINE = { inventory_item_id: '', requested_qty: '', main_category_id: '', sub_category_id: '' };
const SENIOR_MGMT_KEY = '_senior_mgmt';
const PAGE_SIZE = 25;
const EMPTY_FORM = {
  destination_type: 'workshop',
  emp_department_id: '',
  requested_for_employee_id: '',
  remarks: '',
  items: [{ ...EMPTY_LINE }],
};

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

function formatWhen(value) {
  return value ? String(value).slice(0, 19).replace('T', ' ') : '—';
}

function formatStatus(status) {
  const text = String(status || '—').replace(/_/g, ' ').trim();
  if (!text || text === '—') return '—';
  return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function statusChipClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'issued' || s === 'completed' || s === 'closed') return 'admin-stock-chip admin-stock-chip--ok';
  if (s === 'requested' || s === 'pending' || s === 'partial_issued') return 'admin-stock-chip admin-stock-chip--warn';
  return 'admin-stock-chip admin-stock-chip--muted';
}

function destinationLabel(row) {
  const dest = String(row?.destination_type || 'wing').toLowerCase();
  if (dest === 'workshop') return 'Workshop';
  if (dest === 'employee') return 'Employee';
  return row?.wing_name || 'Wing';
}

function destinationFor(row) {
  const dest = String(row?.destination_type || 'wing').toLowerCase();
  if (dest === 'workshop') return 'Workshop';
  if (dest === 'employee') {
    return row.requested_for_employee_name
      || (row.requested_for_employee_id ? `Employee #${row.requested_for_employee_id}` : 'Employee');
  }
  return row.wing_name || '—';
}

function destinationDetail(row) {
  const dest = String(row?.destination_type || '').toLowerCase();
  if (dest === 'employee') {
    if (row.emp_department_name) return row.emp_department_name;
    if (row.requested_for_employee_id && !row.emp_department_id) return 'Senior Management';
    return '';
  }
  if (dest === 'workshop') return '';
  return row.sector_name || '';
}

function employeeMatchesDepartment(employee, departmentId, departments) {
  if (!departmentId) return true;
  if (departmentId === SENIOR_MGMT_KEY) {
    return isSeniorManagementCategory(employee?.employmentCategory || employee?.employment_category);
  }

  const targetId = Number(departmentId);
  if (employee?.emp_department_id != null && Number(employee.emp_department_id) === targetId) {
    return true;
  }

  const dept = departments.find((row) => Number(row.id) === targetId);
  const deptCode = String(dept?.dept_code || '').trim().toLowerCase();
  const deptName = String(dept?.department_name || '').trim().toLowerCase();

  const legacyRaw = String(employee?.department ?? '').trim();
  if (legacyRaw) {
    const legacyNum = Number(legacyRaw);
    if (Number.isInteger(legacyNum) && legacyNum === targetId) return true;
    if (deptCode && legacyRaw.toLowerCase() === deptCode) return true;
  }

  const employeeDeptName = String(employee?.departmentName || employee?.department_name || '').trim().toLowerCase();
  if (employeeDeptName && deptName && employeeDeptName === deptName) return true;

  return false;
}

const AssetRequest = ({ embedded = false }) => {
  const [form, setForm] = useState({ ...EMPTY_FORM, items: [{ ...EMPTY_LINE }] });
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('ok');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [viewRequestId, setViewRequestId] = useState(null);

  const { data: mainCategoriesData } = useGetMainCategoriesQuery();
  const { data: subCategoriesData } = useGetSubCategoriesQuery({});
  const { data: inventoryItemsData } = useGetInventoryItemsQuery({});
  const { data: departmentsData } = useGetEmpDepartmentsQuery({});
  const { data: employeeListData } = useGetAllEmployeeRegistrationsQuery({ light: 1 });
  const { data: requestsData, refetch, isFetching: loadingRequests } = useGetCentralStoreRequestsQuery({});
  const { data: requestDetail, isFetching: loadingDetail } = useGetCentralStoreRequestQuery(viewRequestId, {
    skip: !viewRequestId,
  });
  const [createRequest, { isLoading: creating }] = useCreateCentralStoreRequestMutation();

  const mainCategories = Array.isArray(mainCategoriesData) ? mainCategoriesData : [];
  const subCategories = Array.isArray(subCategoriesData) ? subCategoriesData : [];
  const inventoryItems = Array.isArray(inventoryItemsData) ? inventoryItemsData : [];
  const requests = Array.isArray(requestsData) ? requestsData : [];

  const departments = useMemo(() => {
    const list = Array.isArray(departmentsData) ? departmentsData : [];
    return list.filter((d) => Number(d.activated) !== 0);
  }, [departmentsData]);

  const allEmployees = useMemo(() => {
    if (Array.isArray(employeeListData)) return employeeListData;
    if (Array.isArray(employeeListData?.data)) return employeeListData.data;
    return [];
  }, [employeeListData]);

  const isWorkshopDest = form.destination_type === 'workshop';
  const isEmployeeDest = form.destination_type === 'employee';

  const peopleInDepartment = useMemo(() => {
    if (!isEmployeeDest || !form.emp_department_id) return [];
    return allEmployees
      .filter((emp) => employeeMatchesDepartment(emp, form.emp_department_id, departments))
      .slice()
      .sort((a, b) => getEmployeeDisplayName(a).localeCompare(getEmployeeDisplayName(b)));
  }, [allEmployees, form.emp_department_id, departments, isEmployeeDest]);

  const requestSummary = useMemo(() => {
    return requests.reduce(
      (acc, row) => {
        const status = String(row.status || '').toLowerCase();
        acc.total += 1;
        acc.requestedQty += Number(row.total_requested_qty) || 0;
        acc.issuedQty += Number(row.total_issued_qty) || 0;
        acc.remainingQty += Number(row.total_remaining_qty) || 0;
        if (status === 'requested' || status === 'pending') acc.open += 1;
        if (status === 'partial_issued') acc.partial += 1;
        if (status === 'issued' || status === 'completed' || status === 'closed') acc.issued += 1;
        if (status === 'need_to_procure') acc.procure += 1;
        return acc;
      },
      { total: 0, open: 0, partial: 0, issued: 0, procure: 0, requestedQty: 0, issuedQty: 0, remainingQty: 0 }
    );
  }, [requests]);

  const visibleRequests = useMemo(() => {
    let list = requests;
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((row) => (
        String(row.request_no || '').toLowerCase().includes(q)
        || String(row.status || '').toLowerCase().includes(q)
        || String(row.destination_type || '').toLowerCase().includes(q)
        || String(row.requested_for_employee_name || '').toLowerCase().includes(q)
        || String(row.emp_department_name || '').toLowerCase().includes(q)
        || String(row.wing_name || '').toLowerCase().includes(q)
        || String(row.remarks || '').toLowerCase().includes(q)
      ));
    }
    if (statusFilter) {
      list = list.filter((row) => String(row.status || '').toLowerCase() === statusFilter);
    }
    if (destFilter) {
      list = list.filter((row) => String(row.destination_type || 'wing').toLowerCase() === destFilter);
    }
    return list;
  }, [requests, search, statusFilter, destFilter]);

  const pageCount = Math.max(1, Math.ceil(visibleRequests.length / PAGE_SIZE));
  const pagedRequests = visibleRequests.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, destFilter]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const itemsForLine = (line) => {
    let list = inventoryItems.filter((i) => String(i.status || 'active').toLowerCase() !== 'inactive');
    if (line.main_category_id) {
      list = list.filter((i) => Number(i.main_category_id) === Number(line.main_category_id));
    }
    if (line.sub_category_id) {
      list = list.filter((i) => Number(i.sub_category_id) === Number(line.sub_category_id));
    }
    return list;
  };

  const subsForLine = (line) => {
    if (!line.main_category_id) return [];
    return subCategories.filter((s) => Number(s.main_category_id) === Number(line.main_category_id));
  };

  const updateLine = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((line, i) => {
        if (i !== idx) return line;
        const next = { ...line, [key]: value };
        if (key === 'main_category_id') {
          next.sub_category_id = '';
          next.inventory_item_id = '';
        }
        if (key === 'sub_category_id') next.inventory_item_id = '';
        return next;
      }),
    }));
  };

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, items: [{ ...EMPTY_LINE }] });
    setViewRequestId(null);
    setShowCreate(true);
  };

  const openView = (id) => {
    setShowCreate(false);
    setViewRequestId(id);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const userId = getUserId();
    if (!userId) {
      setMessageType('warn');
      setMessage('Please sign in again.');
      return;
    }

    if (isEmployeeDest) {
      if (!form.emp_department_id) {
        setMessageType('warn');
        setMessage('Select a department (or Senior Management).');
        return;
      }
      if (!form.requested_for_employee_id) {
        setMessageType('warn');
        setMessage('Select the employee this request is for.');
        return;
      }
    }

    const items = form.items
      .map((line) => ({
        inventory_item_id: Number(line.inventory_item_id),
        requested_qty: Number(line.requested_qty),
      }))
      .filter((x) => x.inventory_item_id > 0 && x.requested_qty > 0);
    if (!items.length) {
      setMessageType('warn');
      setMessage('Add at least one catalog item with quantity.');
      return;
    }

    const payload = {
      remarks: form.remarks || null,
      requested_by: userId,
      destination_type: form.destination_type,
      items,
    };

    if (isEmployeeDest) {
      payload.requested_for_employee_id = Number(form.requested_for_employee_id);
      payload.emp_department_id = form.emp_department_id === SENIOR_MGMT_KEY
        ? null
        : Number(form.emp_department_id);
    }

    try {
      await createRequest(payload).unwrap();
      setForm({ ...EMPTY_FORM, items: [{ ...EMPTY_LINE }] });
      setShowCreate(false);
      setMessageType('ok');
      setMessage('Request created. Central Stores will issue or send to procurement.');
      refetch();
    } catch (err) {
      setMessageType('warn');
      setMessage(err?.data?.message || err?.message || 'Failed to create request.');
    }
  };

  return (
    <div className={`asset-request-container${embedded ? ' asset-request-container--embedded' : ''} admin-stock-body`}>
      <AdminPageHeader
        title="Asset Request"
        hint="Review requests sent to Central Stores, then create a new workshop or employee request from a structured register."
        actions={(
          <div className="admin-stock-page-actions">
            <button type="button" className="admin-stock-btn admin-stock-btn--primary" onClick={openCreate}>
              <FaPlus /> New request
            </button>
          </div>
        )}
      />

      <div className="admin-stock-stack">
        {message ? (
          <div className={`admin-stock-msg admin-stock-msg--${messageType === 'ok' ? 'ok' : 'warn'}`}>
            {message}
          </div>
        ) : null}

        <AdminStatGrid
          items={[
            { label: 'Total requests', value: requestSummary.total, hint: loadingRequests ? 'Refreshing…' : 'All destinations' },
            { label: 'Open', value: requestSummary.open, hint: 'Waiting for issue', tone: 'warn' },
            { label: 'Partial', value: requestSummary.partial, hint: 'Some qty issued' },
            { label: 'Issued', value: requestSummary.issued, hint: 'Fully issued', tone: 'ok' },
            { label: 'Remaining qty', value: requestSummary.remainingQty, hint: `${requestSummary.procure} need procure` },
          ]}
        />

        <AdminToolbar>
          <div className="admin-stock-field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
            <label htmlFor="req-search">Find request</label>
            <input
              id="req-search"
              type="search"
              placeholder="Search request no, employee, department, or remarks…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="req-dest-filter">Destination</label>
            <select
              id="req-dest-filter"
              value={destFilter}
              onChange={(e) => setDestFilter(e.target.value)}
            >
              <option value="">All destinations</option>
              <option value="workshop">Workshop</option>
              <option value="employee">Employee</option>
              <option value="wing">Wing</option>
            </select>
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="req-status-filter">Status</label>
            <select
              id="req-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="requested">Requested</option>
              <option value="partial_issued">Partial issued</option>
              <option value="issued">Issued</option>
              <option value="need_to_procure">Need to procure</option>
            </select>
          </div>
        </AdminToolbar>

        <AdminPanel>
          <h3 className="admin-stock-section-title">Request register</h3>
          <p className="admin-stock-section-hint">
            Open a row to see destination, quantities, Central Stores stock, and line items.
          </p>
          <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
            <table className="admin-stock-table">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Destination</th>
                  <th>For</th>
                  <th>Status</th>
                  <th>Items</th>
                  <th>Requested</th>
                  <th>Issued</th>
                  <th>Remaining</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedRequests.length ? (
                  pagedRequests.map((r) => (
                    <tr
                      key={r.id}
                      className="admin-stock-row-click"
                      onClick={() => openView(r.id)}
                    >
                      <td><strong>{r.request_no || `#${r.id}`}</strong></td>
                      <td>
                        <span className="admin-stock-chip admin-stock-chip--muted">
                          {destinationLabel(r)}
                        </span>
                      </td>
                      <td>
                        {destinationFor(r)}
                        {destinationDetail(r) ? (
                          <div style={{ fontSize: 12, color: '#64748b' }}>{destinationDetail(r)}</div>
                        ) : null}
                      </td>
                      <td><span className={statusChipClass(r.status)}>{formatStatus(r.status)}</span></td>
                      <td>{r.item_count ?? '—'}</td>
                      <td>{r.total_requested_qty ?? '—'}</td>
                      <td>{r.total_issued_qty ?? '—'}</td>
                      <td>{r.total_remaining_qty ?? '—'}</td>
                      <td>{formatWhen(r.created_at)}</td>
                      <td>
                        <button
                          type="button"
                          className="admin-stock-btn admin-stock-btn--ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            openView(r.id);
                          }}
                        >
                          <FaEye /> View
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="10" className="admin-stock-empty">No requests match this filter.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="admin-stock-pager">
            <span>
              Showing {visibleRequests.length ? ((page - 1) * PAGE_SIZE) + 1 : 0}
              –
              {Math.min(page * PAGE_SIZE, visibleRequests.length)} of {visibleRequests.length}
            </span>
            <div className="admin-stock-page-actions">
              <button type="button" className="admin-stock-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <span>Page {page} of {pageCount}</span>
              <button type="button" className="admin-stock-btn" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        </AdminPanel>
      </div>

      {showCreate ? (
        <AdminModal
          title="New request"
          wide
          onClose={() => setShowCreate(false)}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" form="asset-request-form" className="admin-stock-btn admin-stock-btn--primary" disabled={creating}>
                {creating ? 'Submitting…' : 'Submit request'}
              </button>
            </>
          )}
        >
          <form id="asset-request-form" onSubmit={handleSubmit}>
            <p className="admin-stock-section-hint">
              Request catalog items from Central Stores. Workshop needs no department; employee requests pick department then person.
            </p>
            <div className={`admin-stock-grid-2${isWorkshopDest ? ' admin-stock-grid-2--single' : ''}`}>
              <div className="admin-stock-field">
                <label htmlFor="ws-req-dest">Destination *</label>
                <select
                  id="ws-req-dest"
                  value={form.destination_type}
                  onChange={(e) => setForm((p) => ({
                    ...p,
                    destination_type: e.target.value,
                    emp_department_id: '',
                    requested_for_employee_id: '',
                  }))}
                  required
                >
                  <option value="workshop">Workshop</option>
                  <option value="employee">Employee</option>
                </select>
              </div>

              {isEmployeeDest ? (
                <div className="admin-stock-field">
                  <label htmlFor="ws-req-dept">Department *</label>
                  <select
                    id="ws-req-dept"
                    value={form.emp_department_id}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      emp_department_id: e.target.value,
                      requested_for_employee_id: '',
                    }))}
                    required
                  >
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.department_name}
                        {d.dept_code ? ` (${d.dept_code})` : ''}
                      </option>
                    ))}
                    <option value={SENIOR_MGMT_KEY}>Senior Management</option>
                  </select>
                </div>
              ) : null}
            </div>

            {isEmployeeDest ? (
              <div className="admin-stock-field">
                <label htmlFor="ws-req-person">Employee *</label>
                <select
                  id="ws-req-person"
                  value={form.requested_for_employee_id}
                  onChange={(e) => setForm((p) => ({ ...p, requested_for_employee_id: e.target.value }))}
                  required
                  disabled={!form.emp_department_id}
                >
                  <option value="">
                    {!form.emp_department_id
                      ? 'Select department first'
                      : peopleInDepartment.length
                        ? 'Select employee'
                        : 'No people in this department'}
                  </option>
                  {peopleInDepartment.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {getEmployeeDisplayName(emp)}
                      {emp.empNo || emp.emp_no ? ` · ${emp.empNo || emp.emp_no}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="admin-stock-field">
              <label htmlFor="ws-req-remarks">Purpose / remarks</label>
              <textarea
                id="ws-req-remarks"
                rows={2}
                value={form.remarks}
                onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Optional notes for this request"
              />
            </div>

            <h3 className="admin-stock-section-title" style={{ marginTop: 8 }}>Catalog lines</h3>
            {form.items.map((line, idx) => {
              const selected = inventoryItems.find((item) => String(item.id) === String(line.inventory_item_id));
              return (
                <div key={`line-${idx}`} className="admin-stock-line admin-stock-line--request">
                  <div className="admin-stock-field">
                    <label>Main category</label>
                    <select
                      value={line.main_category_id}
                      onChange={(e) => updateLine(idx, 'main_category_id', e.target.value)}
                    >
                      <option value="">All</option>
                      {mainCategories.map((c) => (
                        <option key={c.id} value={c.id}>{c.category_name || c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="admin-stock-field">
                    <label>Sub category</label>
                    <select
                      value={line.sub_category_id}
                      onChange={(e) => updateLine(idx, 'sub_category_id', e.target.value)}
                    >
                      <option value="">All</option>
                      {subsForLine(line).map((s) => (
                        <option key={s.id} value={s.id}>{s.sub_category_name || s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="admin-stock-field">
                    <label>Item *</label>
                    <select
                      value={line.inventory_item_id}
                      onChange={(e) => updateLine(idx, 'inventory_item_id', e.target.value)}
                      required
                    >
                      <option value="">Select registered item</option>
                      {itemsForLine(line).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.item_code} — {item.item_name}
                          {item.central_stock != null ? ` (Central ${Number(item.central_stock) || 0})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="admin-stock-field">
                    <label>Qty *</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={line.requested_qty}
                      onChange={(e) => updateLine(idx, 'requested_qty', e.target.value)}
                      required
                    />
                  </div>
                  <button
                    type="button"
                    className="admin-stock-btn admin-stock-btn--ghost"
                    onClick={() => setForm((p) => ({
                      ...p,
                      items: p.items.length > 1 ? p.items.filter((_, i) => i !== idx) : [{ ...EMPTY_LINE }],
                    }))}
                  >
                    Remove
                  </button>
                  {selected ? (
                    <div className="admin-stock-line-meta">
                      Central Stores: <strong>{Number(selected.central_stock ?? selected.current_stock) || 0}</strong>
                      {selected.workshop_stock != null ? ` · Workshop Store: ${Number(selected.workshop_stock) || 0}` : ''}
                      {selected.main_category_name ? ` · ${selected.main_category_name}` : ''}
                      {selected.sub_category_name ? ` / ${selected.sub_category_name}` : ''}
                    </div>
                  ) : null}
                </div>
              );
            })}
            <div className="admin-stock-actions">
              <button
                type="button"
                className="admin-stock-btn"
                onClick={() => setForm((p) => ({ ...p, items: [...p.items, { ...EMPTY_LINE }] }))}
              >
                + Add line
              </button>
            </div>
          </form>
        </AdminModal>
      ) : null}

      {viewRequestId ? (
        <AdminModal
          title={requestDetail?.request_no ? `Request ${requestDetail.request_no}` : `Request #${viewRequestId}`}
          wide
          onClose={() => setViewRequestId(null)}
          footer={<button type="button" className="admin-stock-btn" onClick={() => setViewRequestId(null)}>Close</button>}
        >
          {loadingDetail ? (
            <p className="admin-stock-section-hint">Loading request details…</p>
          ) : requestDetail ? (
            <>
              <div className="admin-stock-detail-grid" style={{ marginBottom: 16 }}>
                <div className="admin-stock-detail-card"><span>Status</span><strong><span className={statusChipClass(requestDetail.status)}>{formatStatus(requestDetail.status)}</span></strong></div>
                <div className="admin-stock-detail-card"><span>Destination</span><strong>{destinationLabel(requestDetail)}</strong></div>
                <div className="admin-stock-detail-card"><span>For</span><strong>{destinationFor(requestDetail)}{destinationDetail(requestDetail) ? ` · ${destinationDetail(requestDetail)}` : ''}</strong></div>
                <div className="admin-stock-detail-card"><span>Created</span><strong>{formatWhen(requestDetail.created_at)}</strong></div>
                <div className="admin-stock-detail-card"><span>Remarks</span><strong>{requestDetail.remarks || '—'}</strong></div>
                <div className="admin-stock-detail-card"><span>Lines</span><strong>{(requestDetail.items || []).length}</strong></div>
              </div>
              <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
                <table className="admin-stock-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Requested</th>
                      <th>Issued</th>
                      <th>Remaining</th>
                      <th>Central Stores</th>
                      <th>Line status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(requestDetail.items || []).length ? (
                      requestDetail.items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <span className="admin-stock-item-code">{item.item_code || `#${item.inventory_item_id}`}</span>
                            <span className="admin-stock-item-name">{item.item_name || '—'}</span>
                          </td>
                          <td>{item.requested_qty ?? '—'}</td>
                          <td>{item.issued_qty ?? '—'}</td>
                          <td>{item.remaining_qty ?? '—'}</td>
                          <td>{item.current_stock ?? '—'}</td>
                          <td><span className={statusChipClass(item.status)}>{formatStatus(item.status)}</span></td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="6" className="admin-stock-empty">No lines on this request.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="admin-stock-section-hint">Request details could not be loaded.</p>
          )}
        </AdminModal>
      ) : null}
    </div>
  );
};

export default AssetRequest;
