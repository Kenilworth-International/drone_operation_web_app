import React, { useEffect, useMemo, useState } from 'react';
import { FaExchangeAlt, FaEye, FaPlus } from 'react-icons/fa';
import {
  useGetStockTransfersQuery,
  useGetStockTransferQuery,
  useCreateStockTransferMutation,
  useGetWorkshopStockAvailabilityQuery,
  useReceiveCentralStockMutation,
} from '../../api/services NodeJs/centralProcurementApi';
import {
  useGetMainCategoriesQuery,
  useGetSubCategoriesQuery,
} from '../../api/services NodeJs/stockAssetsApi';
import {
  AdminModal,
  AdminPageHeader,
  AdminPanel,
  AdminStatGrid,
  AdminToolbar,
} from './shell/AdminStockShell';

const EMPTY_LINE = { inventory_item_id: '', qty: '', device_serial: '', main_category_id: '', sub_category_id: '' };
const PAGE_SIZE = 25;

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

function qtyOf(row, key) {
  if (key === 'central') return Number(row?.central_stock ?? row?.current_stock) || 0;
  if (key === 'workshop') return Number(row?.workshop_stock) || 0;
  return qtyOf(row, 'central') + qtyOf(row, 'workshop');
}

function categoryPath(row) {
  return [row?.main_category_name, row?.sub_category_name, row?.sub_sub_category_name]
    .filter(Boolean)
    .join(' / ') || '—';
}

function formatWhen(value) {
  return value ? String(value).slice(0, 19).replace('T', ' ') : '—';
}

function stockChip(row) {
  const central = qtyOf(row, 'central');
  const workshop = qtyOf(row, 'workshop');
  if (central > 0) return <span className="admin-stock-chip admin-stock-chip--ok">In Central Stores</span>;
  if (workshop > 0) return <span className="admin-stock-chip">Workshop only</span>;
  return <span className="admin-stock-chip admin-stock-chip--warn">No stock</span>;
}

const AssetTransfer = ({ embedded = false }) => {
  const [form, setForm] = useState({
    remarks: '',
    destination_type: 'workshop',
    lines: [{ ...EMPTY_LINE }],
  });
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('ok');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [filterMainCategory, setFilterMainCategory] = useState('');
  const [filterSubCategory, setFilterSubCategory] = useState('');
  const [page, setPage] = useState(1);
  const [receiveForm, setReceiveForm] = useState({
    inventory_item_id: '',
    qty: '',
    remarks: '',
  });
  const [selectedItem, setSelectedItem] = useState(null);
  const [showReceive, setShowReceive] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [viewTransferId, setViewTransferId] = useState(null);

  const { data: mainCategoriesData } = useGetMainCategoriesQuery();
  const { data: subCategoriesData } = useGetSubCategoriesQuery({});
  const { data: stockData, refetch: refetchStock, isFetching: loadingStock } = useGetWorkshopStockAvailabilityQuery({});
  const { data: transfersData, refetch } = useGetStockTransfersQuery({
    destination_type: 'workshop',
  });
  const { data: transferDetail, isFetching: loadingTransfer } = useGetStockTransferQuery(viewTransferId, {
    skip: !viewTransferId,
  });
  const [createTransfer, { isLoading: saving }] = useCreateStockTransferMutation();
  const [receiveCentralStock, { isLoading: receiving }] = useReceiveCentralStockMutation();

  const mainCategories = Array.isArray(mainCategoriesData) ? mainCategoriesData : [];
  const subCategories = Array.isArray(subCategoriesData) ? subCategoriesData : [];
  const stockRows = Array.isArray(stockData) ? stockData : [];
  const transfers = Array.isArray(transfersData) ? transfersData : [];

  const stockById = useMemo(() => {
    const map = new Map();
    stockRows.forEach((r) => map.set(String(r.inventory_item_id), r));
    return map;
  }, [stockRows]);

  const stockSummary = useMemo(() => {
    return stockRows.reduce(
      (acc, row) => {
        const central = qtyOf(row, 'central');
        const workshop = qtyOf(row, 'workshop');
        acc.items += 1;
        acc.centralQty += central;
        acc.workshopQty += workshop;
        if (central > 0) acc.centralSkus += 1;
        if (central <= 0 && workshop <= 0) acc.emptySkus += 1;
        return acc;
      },
      { items: 0, centralQty: 0, workshopQty: 0, centralSkus: 0, emptySkus: 0 }
    );
  }, [stockRows]);

  const visibleStockRows = useMemo(() => {
    let list = stockRows;
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => (
        String(r.item_code || '').toLowerCase().includes(q)
        || String(r.item_name || '').toLowerCase().includes(q)
        || String(r.material_no || '').toLowerCase().includes(q)
      ));
    }
    if (filterMainCategory) {
      list = list.filter((r) => Number(r.main_category_id) === Number(filterMainCategory));
    }
    if (filterSubCategory) {
      list = list.filter((r) => Number(r.sub_category_id) === Number(filterSubCategory));
    }
    if (stockFilter === 'central') {
      list = list.filter((r) => qtyOf(r, 'central') > 0);
    } else if (stockFilter === 'workshop') {
      list = list.filter((r) => qtyOf(r, 'workshop') > 0);
    } else if (stockFilter === 'empty') {
      list = list.filter((r) => qtyOf(r, 'central') <= 0 && qtyOf(r, 'workshop') <= 0);
    }
    return list;
  }, [stockRows, search, filterMainCategory, filterSubCategory, stockFilter]);

  const pageCount = Math.max(1, Math.ceil(visibleStockRows.length / PAGE_SIZE));
  const pagedStockRows = visibleStockRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, filterMainCategory, filterSubCategory, stockFilter]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const filterSubs = useMemo(() => {
    if (!filterMainCategory) return subCategories;
    return subCategories.filter((s) => Number(s.main_category_id) === Number(filterMainCategory));
  }, [subCategories, filterMainCategory]);

  const itemsForLine = (line) => {
    let list = stockRows.filter((r) => qtyOf(r, 'central') > 0);
    if (line.main_category_id) {
      list = list.filter((r) => Number(r.main_category_id) === Number(line.main_category_id));
    }
    if (line.sub_category_id) {
      list = list.filter((r) => Number(r.sub_category_id) === Number(line.sub_category_id));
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
      lines: prev.lines.map((line, i) => {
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

  const openReceive = (item = null) => {
    setReceiveForm({
      inventory_item_id: item ? String(item.inventory_item_id) : '',
      qty: '',
      remarks: '',
    });
    setSelectedItem(null);
    setShowReceive(true);
  };

  const openTransfer = (item = null) => {
    setForm({
      remarks: '',
      destination_type: 'workshop',
      lines: [{
        ...EMPTY_LINE,
        inventory_item_id: item && qtyOf(item, 'central') > 0 ? String(item.inventory_item_id) : '',
        main_category_id: item?.main_category_id ? String(item.main_category_id) : '',
        sub_category_id: item?.sub_category_id ? String(item.sub_category_id) : '',
      }],
    });
    setSelectedItem(null);
    setShowTransfer(true);
  };

  const handleReceive = async (e) => {
    e.preventDefault();
    const userId = getUserId();
    if (!userId) {
      setMessageType('warn');
      setMessage('Please sign in again.');
      return;
    }
    const inventoryItemId = Number(receiveForm.inventory_item_id);
    const qty = Number(receiveForm.qty);
    if (!inventoryItemId || qty <= 0) {
      setMessageType('warn');
      setMessage('Select an item and enter a quantity greater than 0.');
      return;
    }
    try {
      await receiveCentralStock({
        inventory_item_id: inventoryItemId,
        qty,
        remarks: receiveForm.remarks || null,
        received_by: userId,
      }).unwrap();
      setReceiveForm({ inventory_item_id: '', qty: '', remarks: '' });
      setShowReceive(false);
      setSelectedItem(null);
      setMessageType('ok');
      setMessage('Stock added to Central Stores.');
      refetchStock();
    } catch (err) {
      setMessageType('warn');
      setMessage(err?.data?.message || err?.message || 'Failed to add Central Stores stock.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const userId = getUserId();
    if (!userId) {
      setMessageType('warn');
      setMessage('Please sign in again.');
      return;
    }
    const lines = form.lines
      .map((line) => ({
        inventory_item_id: Number(line.inventory_item_id),
        qty: Number(line.qty),
        device_serial: line.device_serial?.trim() || null,
      }))
      .filter((x) => x.inventory_item_id > 0 && x.qty > 0);
    if (!lines.length) {
      setMessageType('warn');
      setMessage('Add at least one line with available central stock and quantity.');
      return;
    }
    for (const line of lines) {
      const avail = stockById.get(String(line.inventory_item_id));
      if (!avail || qtyOf(avail, 'central') < line.qty) {
        setMessageType('warn');
        setMessage(`Insufficient central stock for item #${line.inventory_item_id}.`);
        return;
      }
    }

    try {
      await createTransfer({
        transferred_by: userId,
        remarks: form.remarks || null,
        destination_type: form.destination_type || 'workshop',
        lines,
      }).unwrap();
      setForm({ remarks: '', destination_type: 'workshop', lines: [{ ...EMPTY_LINE }] });
      setShowTransfer(false);
      setSelectedItem(null);
      setMessageType('ok');
      setMessage('Transfer completed. Central stock updated.');
      refetch();
      refetchStock();
    } catch (err) {
      setMessageType('warn');
      setMessage(err?.data?.message || err?.message || 'Transfer failed.');
    }
  };

  const selectedReceiveItem = stockById.get(String(receiveForm.inventory_item_id));

  return (
    <div className={`assets-transfer-container${embedded ? ' assets-transfer-container--embedded' : ''} admin-stock-body`}>
      <AdminPageHeader
        title="Asset Transfer"
        hint="Review Central Stores and Workshop Store stock, then add or transfer quantities from a structured register."
        actions={(
          <div className="admin-stock-page-actions">
            <button type="button" className="admin-stock-btn" onClick={() => openReceive()}>
              <FaPlus /> Add stock
            </button>
            <button type="button" className="admin-stock-btn admin-stock-btn--primary" onClick={() => openTransfer()}>
              <FaExchangeAlt /> New transfer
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
            { label: 'Catalog items', value: stockSummary.items, hint: loadingStock ? 'Refreshing…' : 'Active register' },
            { label: 'In Central Stores', value: stockSummary.centralSkus, hint: 'Items with stock', tone: 'ok' },
            { label: 'Central qty', value: stockSummary.centralQty, hint: 'Available to transfer' },
            { label: 'Workshop qty', value: stockSummary.workshopQty, hint: 'Already transferred' },
            { label: 'No stock', value: stockSummary.emptySkus, hint: 'Need opening qty', tone: 'warn' },
          ]}
        />

        <AdminToolbar>
          <div className="admin-stock-field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
            <label htmlFor="xfer-search">Find stock</label>
            <input
              id="xfer-search"
              type="search"
              placeholder="Search item code, name, or material no…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="stock-main-filter">Main category</label>
            <select
              id="stock-main-filter"
              value={filterMainCategory}
              onChange={(e) => {
                setFilterMainCategory(e.target.value);
                setFilterSubCategory('');
              }}
            >
              <option value="">All</option>
              {mainCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.category_name || c.name}</option>
              ))}
            </select>
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="stock-sub-filter">Sub category</label>
            <select
              id="stock-sub-filter"
              value={filterSubCategory}
              onChange={(e) => setFilterSubCategory(e.target.value)}
            >
              <option value="">All</option>
              {filterSubs.map((s) => (
                <option key={s.id} value={s.id}>{s.sub_category_name || s.name}</option>
              ))}
            </select>
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="stock-level-filter">Show</label>
            <select
              id="stock-level-filter"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
            >
              <option value="all">All items</option>
              <option value="central">In Central Stores</option>
              <option value="workshop">In Workshop Store</option>
              <option value="empty">No stock in either store</option>
            </select>
          </div>
        </AdminToolbar>

        <AdminPanel>
          <h3 className="admin-stock-section-title">Stock register</h3>
          <p className="admin-stock-section-hint">
            Open a row to see store balances, add Central Stores quantity, or start a transfer.
          </p>
          <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
            <table className="admin-stock-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Material No</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Central Stores</th>
                  <th>Workshop Store</th>
                  <th>Total</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedStockRows.length ? (
                  pagedStockRows.map((row) => (
                    <tr
                      key={row.inventory_item_id}
                      className="admin-stock-row-click"
                      onClick={() => setSelectedItem(row)}
                    >
                      <td>
                        <span className="admin-stock-item-code">{row.item_code}</span>
                        <span className="admin-stock-item-name">{row.item_name}</span>
                      </td>
                      <td>{row.material_no || '—'}</td>
                      <td>{categoryPath(row)}</td>
                      <td>{stockChip(row)}</td>
                      <td>{qtyOf(row, 'central')}</td>
                      <td>{qtyOf(row, 'workshop')}</td>
                      <td>{qtyOf(row, 'total')}</td>
                      <td>
                        <button
                          type="button"
                          className="admin-stock-btn admin-stock-btn--ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedItem(row);
                          }}
                        >
                          <FaEye /> View
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" className="admin-stock-empty">No inventory items match this filter.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="admin-stock-pager">
            <span>
              Showing {visibleStockRows.length ? ((page - 1) * PAGE_SIZE) + 1 : 0}
              –
              {Math.min(page * PAGE_SIZE, visibleStockRows.length)} of {visibleStockRows.length}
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

        <AdminPanel>
          <h3 className="admin-stock-section-title">Recent transfers</h3>
          <p className="admin-stock-section-hint">Open a transfer to review destination, quantities, and line items.</p>
          <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
            <table className="admin-stock-table">
              <thead>
                <tr>
                  <th>Transfer</th>
                  <th>By</th>
                  <th>Lines</th>
                  <th>Total qty</th>
                  <th>When</th>
                  <th>Remarks</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {transfers.length ? (
                  transfers.map((t) => (
                    <tr key={t.id} className="admin-stock-row-click" onClick={() => setViewTransferId(t.id)}>
                      <td><strong>#{t.id}</strong></td>
                      <td>{t.transferred_by_name || t.transferred_by || '—'}</td>
                      <td>{t.line_count ?? '—'}</td>
                      <td>{t.total_qty ?? '—'}</td>
                      <td>{formatWhen(t.transferred_at)}</td>
                      <td>{t.remarks || '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="admin-stock-btn admin-stock-btn--ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewTransferId(t.id);
                          }}
                        >
                          <FaEye /> View
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="admin-stock-empty">No transfers yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </AdminPanel>
      </div>

      {selectedItem ? (
        <AdminModal
          title={`${selectedItem.item_code} · ${selectedItem.item_name}`}
          onClose={() => setSelectedItem(null)}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={() => setSelectedItem(null)}>Close</button>
              <button type="button" className="admin-stock-btn" onClick={() => openReceive(selectedItem)}>Add stock</button>
              <button
                type="button"
                className="admin-stock-btn admin-stock-btn--primary"
                disabled={qtyOf(selectedItem, 'central') <= 0}
                onClick={() => openTransfer(selectedItem)}
              >
                Transfer
              </button>
            </>
          )}
        >
          <div className="admin-stock-detail-grid">
            <div className="admin-stock-detail-card"><span>Material No</span><strong>{selectedItem.material_no || '—'}</strong></div>
            <div className="admin-stock-detail-card"><span>Category</span><strong>{categoryPath(selectedItem)}</strong></div>
            <div className="admin-stock-detail-card"><span>Central Stores</span><strong>{qtyOf(selectedItem, 'central')}</strong></div>
            <div className="admin-stock-detail-card"><span>Workshop Store</span><strong>{qtyOf(selectedItem, 'workshop')}</strong></div>
            <div className="admin-stock-detail-card"><span>Total stock</span><strong>{qtyOf(selectedItem, 'total')}</strong></div>
            <div className="admin-stock-detail-card"><span>Status</span><strong>{stockChip(selectedItem)}</strong></div>
          </div>
        </AdminModal>
      ) : null}

      {showReceive ? (
        <AdminModal
          title="Add stock to Central Stores"
          onClose={() => setShowReceive(false)}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={() => setShowReceive(false)}>Cancel</button>
              <button type="submit" form="receive-central-form" className="admin-stock-btn admin-stock-btn--primary" disabled={receiving}>
                {receiving ? 'Adding…' : 'Add to Central Stores'}
              </button>
            </>
          )}
        >
          <form id="receive-central-form" onSubmit={handleReceive}>
            <div className="admin-stock-field">
              <label htmlFor="receive-item">Item *</label>
              <select
                id="receive-item"
                value={receiveForm.inventory_item_id}
                onChange={(e) => setReceiveForm((p) => ({ ...p, inventory_item_id: e.target.value }))}
                required
              >
                <option value="">Select item</option>
                {stockRows.map((item) => (
                  <option key={item.inventory_item_id} value={item.inventory_item_id}>
                    {item.item_code} — {item.item_name} (Central {qtyOf(item, 'central')})
                  </option>
                ))}
              </select>
            </div>
            {selectedReceiveItem ? (
              <p className="admin-stock-section-hint">
                Current Central Stores qty: <strong>{qtyOf(selectedReceiveItem, 'central')}</strong>
                {' · '}Workshop Store: <strong>{qtyOf(selectedReceiveItem, 'workshop')}</strong>
              </p>
            ) : null}
            <div className="admin-stock-grid-2">
              <div className="admin-stock-field">
                <label htmlFor="receive-qty">Quantity *</label>
                <input
                  id="receive-qty"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={receiveForm.qty}
                  onChange={(e) => setReceiveForm((p) => ({ ...p, qty: e.target.value }))}
                  required
                />
              </div>
              <div className="admin-stock-field">
                <label htmlFor="receive-remarks">Remarks</label>
                <input
                  id="receive-remarks"
                  type="text"
                  value={receiveForm.remarks}
                  onChange={(e) => setReceiveForm((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Optional note"
                />
              </div>
            </div>
          </form>
        </AdminModal>
      ) : null}

      {showTransfer ? (
        <AdminModal
          title="New transfer"
          wide
          onClose={() => setShowTransfer(false)}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={() => setShowTransfer(false)}>Cancel</button>
              <button type="submit" form="stock-transfer-form" className="admin-stock-btn admin-stock-btn--primary" disabled={saving}>
                {saving ? 'Transferring…' : 'Submit transfer'}
              </button>
            </>
          )}
        >
          <form id="stock-transfer-form" onSubmit={handleSubmit}>
            <p className="admin-stock-section-hint">
              Move Central Stores stock to Workshop. Only items with available Central Stores quantity can be transferred.
            </p>
            <div className="admin-stock-grid-2">
              <div className="admin-stock-field">
                <label htmlFor="xfer-dest">Destination *</label>
                <select
                  id="xfer-dest"
                  value={form.destination_type}
                  onChange={(e) => setForm((p) => ({ ...p, destination_type: e.target.value }))}
                  required
                >
                  <option value="workshop">Workshop</option>
                  <option value="wing" disabled>Wing (coming soon)</option>
                </select>
              </div>
              <div className="admin-stock-field">
                <label htmlFor="xfer-remarks">Remarks</label>
                <textarea
                  id="xfer-remarks"
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Optional note for this transfer"
                />
              </div>
            </div>

            <h3 className="admin-stock-section-title">Lines</h3>
            {form.lines.map((line, idx) => {
              const selected = stockById.get(String(line.inventory_item_id));
              return (
                <div key={`xfer-${idx}`} className="admin-stock-line admin-stock-line--transfer">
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
                    <label>Item (in stock) *</label>
                    <select
                      value={line.inventory_item_id}
                      onChange={(e) => updateLine(idx, 'inventory_item_id', e.target.value)}
                      required
                    >
                      <option value="">Select item</option>
                      {itemsForLine(line).map((item) => (
                        <option key={item.inventory_item_id} value={item.inventory_item_id}>
                          {item.item_code} — {item.item_name} ({qtyOf(item, 'central')})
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
                      value={line.qty}
                      onChange={(e) => updateLine(idx, 'qty', e.target.value)}
                      required
                    />
                  </div>
                  <div className="admin-stock-field">
                    <label>Serial</label>
                    <input
                      type="text"
                      value={line.device_serial}
                      onChange={(e) => updateLine(idx, 'device_serial', e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <button
                    type="button"
                    className="admin-stock-btn admin-stock-btn--ghost"
                    onClick={() => setForm((p) => ({
                      ...p,
                      lines: p.lines.length > 1 ? p.lines.filter((_, i) => i !== idx) : [{ ...EMPTY_LINE }],
                    }))}
                  >
                    Remove
                  </button>
                  {selected ? (
                    <div className="admin-stock-line-meta">
                      Available central stock: <strong>{qtyOf(selected, 'central')}</strong>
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
                onClick={() => setForm((p) => ({ ...p, lines: [...p.lines, { ...EMPTY_LINE }] }))}
              >
                + Add line
              </button>
            </div>
          </form>
        </AdminModal>
      ) : null}

      {viewTransferId ? (
        <AdminModal
          title={`Transfer #${viewTransferId}`}
          wide
          onClose={() => setViewTransferId(null)}
          footer={<button type="button" className="admin-stock-btn" onClick={() => setViewTransferId(null)}>Close</button>}
        >
          {loadingTransfer ? (
            <p className="admin-stock-section-hint">Loading transfer details…</p>
          ) : transferDetail ? (
            <>
              <div className="admin-stock-detail-grid" style={{ marginBottom: 16 }}>
                <div className="admin-stock-detail-card"><span>Transferred by</span><strong>{transferDetail.transferred_by_name || transferDetail.transferred_by || '—'}</strong></div>
                <div className="admin-stock-detail-card"><span>When</span><strong>{formatWhen(transferDetail.transferred_at)}</strong></div>
                <div className="admin-stock-detail-card"><span>Destination</span><strong>{transferDetail.destination_type || 'workshop'}</strong></div>
                <div className="admin-stock-detail-card"><span>Remarks</span><strong>{transferDetail.remarks || '—'}</strong></div>
              </div>
              <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
                <table className="admin-stock-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Serial</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(transferDetail.items || []).length ? (
                      transferDetail.items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <span className="admin-stock-item-code">{item.item_code || `#${item.inventory_item_id}`}</span>
                            <span className="admin-stock-item-name">{item.item_name || '—'}</span>
                          </td>
                          <td>{item.qty}</td>
                          <td>{item.device_serial || '—'}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="3" className="admin-stock-empty">No lines on this transfer.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="admin-stock-section-hint">Transfer details could not be loaded.</p>
          )}
        </AdminModal>
      ) : null}
    </div>
  );
};

export default AssetTransfer;
