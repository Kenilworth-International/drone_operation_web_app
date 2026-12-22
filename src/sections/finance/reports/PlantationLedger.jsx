import React, { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiDownload, FiFileText, FiRefreshCw } from 'react-icons/fi';
import { useGetPlantationLedgerQuery } from '../../../api/services NodeJs/plantationInvoiceApi';
import { useGetEstatesListQuery } from '../../../api/services NodeJs/plantationDashboardApi';
import {
  LEDGER_HEADERS,
  buildLedgerRows,
  downloadLedgerExcel,
  downloadLedgerPdf,
  financialYearLabel,
  formatDotDate,
  formatLedgerMoney,
} from './plantationLedgerExport';

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Plantation ledger (A/C 1030): starts from the initial balance set in Corporate Customer,
 * then invoices, credit notes and payments month by month.
 */
export default function PlantationLedger({ plantations = [] }) {
  const [plantationId, setPlantationId] = useState('');
  const [estateId, setEstateId] = useState('');
  const [endDate, setEndDate] = useState(todayYmd);
  const [exporting, setExporting] = useState(false);

  const selectedPlantation = plantations.find((p) => String(p.id) === String(plantationId));
  // Estate-based plantations keep one ledger per estate.
  const estateMode =
    selectedPlantation?.plantation_invoicing != null && Number(selectedPlantation.plantation_invoicing) === 0;
  const { data: estatesPayload, isFetching: estatesLoading } = useGetEstatesListQuery(plantationId, {
    skip: !plantationId || !estateMode,
  });
  const estates = useMemo(() => {
    const raw = estatesPayload?.data ?? estatesPayload;
    return Array.isArray(raw) ? raw : [];
  }, [estatesPayload]);
  const ready = Boolean(plantationId) && (!estateMode || Boolean(estateId));

  const { data: ledger, isFetching, isError, error, refetch } = useGetPlantationLedgerQuery(
    { plantation_id: plantationId, estate_id: estateMode ? estateId : undefined, end_date: endDate },
    { skip: !ready, refetchOnMountOrArgChange: true }
  );

  const rows = useMemo(() => buildLedgerRows(ledger), [ledger]);

  const exportPdf = async () => {
    if (!ledger) return;
    setExporting(true);
    try {
      await downloadLedgerPdf(ledger);
    } catch (err) {
      toast.error(err?.message || 'Could not create PDF');
    } finally {
      setExporting(false);
    }
  };

  const exportExcel = () => {
    if (!ledger) return;
    try {
      downloadLedgerExcel(ledger);
    } catch (err) {
      toast.error(err?.message || 'Could not create Excel file');
    }
  };

  return (
    <>
      <div className="inv-panel inv-panel-pad" style={{ marginBottom: 14 }}>
        <div className="inv-toolbar">
          <div className="inv-toolbar-fields">
            <div className="inv-field inv-field--plantation">
              <label htmlFor="ledger-plantation">Plantation</label>
              <select
                id="ledger-plantation"
                value={plantationId}
                onChange={(e) => {
                  setPlantationId(e.target.value);
                  setEstateId('');
                }}
              >
                <option value="">Select plantation…</option>
                {plantations.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.plantation}
                    {Number(p.plantation_invoicing) === 0 ? ' (per estate)' : ''}
                  </option>
                ))}
              </select>
            </div>
            {estateMode ? (
              <div className="inv-field inv-field--plantation">
                <label htmlFor="ledger-estate">Estate</label>
                <select
                  id="ledger-estate"
                  value={estateId}
                  onChange={(e) => setEstateId(e.target.value)}
                  disabled={estatesLoading}
                >
                  <option value="">{estatesLoading ? 'Loading…' : 'Select estate…'}</option>
                  {estates.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.estate}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="inv-field">
              <label htmlFor="ledger-end">As at</label>
              <input
                id="ledger-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value || todayYmd())}
              />
            </div>
          </div>
          <div className="inv-toolbar-actions">
            <button
              type="button"
              className="inv-btn inv-btn--secondary"
              onClick={() => refetch()}
              disabled={!ready || isFetching}
            >
              <FiRefreshCw />
              Refresh
            </button>
            <button
              type="button"
              className="inv-btn inv-btn--secondary"
              onClick={exportExcel}
              disabled={!ledger || isFetching}
            >
              <FiDownload />
              Excel
            </button>
            <button
              type="button"
              className="inv-btn inv-btn--primary"
              onClick={() => void exportPdf()}
              disabled={!ledger || isFetching || exporting}
            >
              <FiFileText />
              {exporting ? 'Preparing…' : 'PDF'}
            </button>
          </div>
        </div>
      </div>

      {!plantationId ? (
        <div className="inv-empty">
          <strong>Select a plantation</strong>
          <p>The ledger starts from the plantation&apos;s initial balance (A/C 1030) and runs to the selected date.</p>
        </div>
      ) : !ready ? (
        <div className="inv-empty">
          <strong>Select an estate</strong>
          <p>
            {selectedPlantation?.plantation || 'This plantation'} is invoiced per estate. Each estate has its own
            ledger, starting from the estate&apos;s initial balance.
          </p>
        </div>
      ) : isFetching ? (
        <div className="inv-loading">
          <Bars height={48} width={48} color="#1d4ed8" ariaLabel="loading" />
        </div>
      ) : isError ? (
        <div className="inv-empty">
          <strong>Could not load ledger</strong>
          <p>{error?.data?.message || error?.error || 'Please try again.'}</p>
        </div>
      ) : ledger ? (
        <div className="inv-panel inv-ledger">
          <div className="inv-ledger-head">
            <div>
              <h3>
                {String(ledger.estate?.name || ledger.plantation?.name || '').toUpperCase()}
                {ledger.estate ? <small className="inv-ledger-sub"> · {ledger.plantation?.name}</small> : null}
              </h3>
              <span>
                Financial year {financialYearLabel(ledger.end_date)} · Ledger balance ·{' '}
                {formatDotDate(ledger.as_of)} - {formatDotDate(ledger.end_date)}
              </span>
            </div>
            <div className="inv-ledger-due">
              <span>Total due</span>
              <strong>LKR {formatLedgerMoney(ledger.closing_balance)}</strong>
            </div>
          </div>
          {!ledger.opening_balance_set ? (
            <p className="inv-ledger-warn">
              Initial balance (A/C 1030) is not set for this {ledger.estate ? 'estate' : 'plantation'} - the
              ledger starts from 0.00. Set it in Corporate Customer
              {ledger.estate ? ' (click the plantation name, then the estate)' : ''}.
            </p>
          ) : null}
          <div className="inv-table-wrap">
            <table className="inv-table inv-ledger-table">
              <thead>
                <tr>
                  {LEDGER_HEADERS.map((h, i) => (
                    <th key={h} className={i >= 3 ? 'num' : undefined}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <tr key={idx} className={`inv-ledger-row inv-ledger-row--${r.kind}`}>
                    <td>{r.date ? formatDotDate(r.date) : ''}</td>
                    <td>{r.description}</td>
                    <td>{r.details}</td>
                    <td className="num">{r.debit != null ? formatLedgerMoney(r.debit) : ''}</td>
                    <td className="num">{r.credit != null ? formatLedgerMoney(r.credit) : ''}</td>
                    <td className="num">{r.balance != null ? formatLedgerMoney(r.balance) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  );
}
