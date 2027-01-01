import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  addMonths,
  isSameMonth,
} from 'date-fns';
import { Bars } from 'react-loader-spinner';
import { toast } from 'react-toastify';
import CustomDropdown from '../../../components/CustomDropdown';
import {
  useGetPlantationMonthlyPlanAcceptBoardQuery,
  useBulkApprovePlantationMonthlyPlanRequestsMutation,
  useBulkRejectPlantationMonthlyPlanRequestsMutation,
  useChangePlantationMonthlyPlanLineDateMutation,
  useChangeAcceptedPlantationMonthlyPlanDateMutation,
  useReviseAcceptedPlantationMonthlyPlanMutation,
} from '../../../api/services NodeJs/plantationDashboardApi';
import {
  buildBulkApprovePayload,
  buildBulkRejectPayload,
} from '../../opsroom/plantation-plan-requests/plantationMonthlyPlanApproval';
import { useGetHrHolidayCalendarQuery } from '../../../api/services NodeJs/hrLeaveApi';
import {
  buildHolidayMetaByDate,
  extractHolidayRows,
  holidayCellClass,
  holidayHoverText,
  holidayTypeShortLabel,
} from './bookingHolidayDisplay';
import '../../../styles/acceptMonthlyPlansBoard.css';
import '../../../styles/bookingsCalender.css';
import '../../../styles/updateservices.css';

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ALL_MISSIONS = { id: '', group: 'All missions' };
const ALL_CROPS = { id: '', group: 'All crops' };

function resolvePlantationId(item, estatePlantationMap) {
  if (item?.plantationId != null && item.plantationId !== '') {
    return Number(item.plantationId);
  }
  if (item?.estateId == null) return null;
  const mapped = estatePlantationMap.get(Number(item.estateId));
  return mapped != null ? Number(mapped) : null;
}

function resolveRegionId(item, estateRegionMap) {
  if (item?.regionId != null && item.regionId !== '') {
    return Number(item.regionId);
  }
  if (item?.estateId == null) return null;
  const mapped = estateRegionMap.get(Number(item.estateId));
  return mapped != null ? Number(mapped) : null;
}

function idSet(ids) {
  return new Set((ids || []).map((id) => String(id)));
}

function itemMatchesFilters(item, filters, estatePlantationMap, estateRegionMap) {
  const { plantationIds, regionIds, estateIds, missionTypeId, cropTypeId } = filters;
  if (plantationIds?.length) {
    const pid = resolvePlantationId(item, estatePlantationMap);
    if (pid == null || !idSet(plantationIds).has(String(pid))) return false;
  }
  if (regionIds?.length) {
    const rid = resolveRegionId(item, estateRegionMap);
    if (rid == null || !idSet(regionIds).has(String(rid))) return false;
  }
  if (estateIds?.length && !idSet(estateIds).has(String(item.estateId))) return false;
  if (missionTypeId) {
    const m = String(missionTypeId).toLowerCase();
    if (String(item.missionTypeId || '').toLowerCase() !== m) return false;
  }
  if (cropTypeId && Number(item.cropTypeId) !== Number(cropTypeId)) return false;
  return true;
}

function hasActiveFilters(filters) {
  return Boolean(
    (filters.plantationIds && filters.plantationIds.length) ||
      (filters.regionIds && filters.regionIds.length) ||
      (filters.estateIds && filters.estateIds.length) ||
      filters.missionTypeId ||
      filters.cropTypeId
  );
}

function planMonthlyRequestId(plan) {
  const requestId = Number(plan?.requestId);
  return Number.isFinite(requestId) && requestId > 0 ? requestId : null;
}

function planSourceLabel(plan) {
  const requestId = planMonthlyRequestId(plan);
  return requestId ? `Monthly request #${requestId}` : 'Booking';
}

const SLOT_CELL_ORDER = { pending: 0, rejected: 1 };

function sortSlotsForCellDisplay(slots) {
  return [...slots].sort((a, b) => {
    const ao = SLOT_CELL_ORDER[a.slotStatus] ?? 9;
    const bo = SLOT_CELL_ORDER[b.slotStatus] ?? 9;
    if (ao !== bo) return ao - bo;
    return String(a.slotKey).localeCompare(String(b.slotKey));
  });
}

function monthDateBounds(yearMonth) {
  const ym = String(yearMonth || '');
  if (!/^\d{4}-\d{2}$/.test(ym)) {
    return { min: '', max: '' };
  }
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    min: `${ym}-01`,
    max: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}

export default function AcceptMonthlyPlansBoard({
  estates = [],
  missionTypes = [],
  cropTypes = [],
  currentMonth,
  onMonthChange,
  onApproved,
}) {
  const yearMonth = format(currentMonth, 'yyyy-MM');
  const dateBounds = useMemo(() => monthDateBounds(yearMonth), [yearMonth]);

  const [filterPlantationIds, setFilterPlantationIds] = useState([]);
  const [filterRegionIds, setFilterRegionIds] = useState([]);
  const [filterEstateIds, setFilterEstateIds] = useState([]);
  const [filterMission, setFilterMission] = useState(null);
  const [filterCrop, setFilterCrop] = useState(null);
  const [selectedSlots, setSelectedSlots] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const contextMenuRef = useRef(null);
  const [changeDateModal, setChangeDateModal] = useState(null);
  const [changeDateValue, setChangeDateValue] = useState('');
  const [reviseTarget, setReviseTarget] = useState(null);

  const estatePlantationMap = useMemo(() => {
    const map = new Map();
    for (const estate of estates) {
      if (estate?.id == null) continue;
      map.set(Number(estate.id), estate.plantation != null ? Number(estate.plantation) : null);
    }
    return map;
  }, [estates]);

  const estateRegionMap = useMemo(() => {
    const map = new Map();
    for (const estate of estates) {
      if (estate?.id == null) continue;
      map.set(Number(estate.id), estate.region != null ? Number(estate.region) : null);
    }
    return map;
  }, [estates]);

  const filters = useMemo(
    () => ({
      plantationIds: filterPlantationIds,
      regionIds: filterRegionIds,
      estateIds: filterEstateIds,
      missionTypeId: filterMission?.id ?? null,
      cropTypeId: filterCrop?.id ?? null,
    }),
    [filterPlantationIds, filterRegionIds, filterEstateIds, filterMission, filterCrop]
  );

  const filtersActive = hasActiveFilters(filters);

  const { data: board, isLoading, isError, refetch, isFetching } =
    useGetPlantationMonthlyPlanAcceptBoardQuery({ yearMonth, status: 'open' });
  const { data: holidayResponse } = useGetHrHolidayCalendarQuery({ yearMonth });
  const holidayMetaByDate = useMemo(
    () => buildHolidayMetaByDate(extractHolidayRows(holidayResponse)),
    [holidayResponse]
  );

  const [bulkApprove] = useBulkApprovePlantationMonthlyPlanRequestsMutation();
  const [bulkReject] = useBulkRejectPlantationMonthlyPlanRequestsMutation();
  const [changeLineDate, { isLoading: changingPendingDate }] =
    useChangePlantationMonthlyPlanLineDateMutation();
  const [changeAcceptedPlanDate, { isLoading: changingAcceptedDate }] =
    useChangeAcceptedPlantationMonthlyPlanDateMutation();
  const [reviseAcceptedPlan, { isLoading: revisingPlan }] =
    useReviseAcceptedPlantationMonthlyPlanMutation();
  const changingDate = changingPendingDate || changingAcceptedDate;

  const existingPlans = board?.existingPlans || [];
  const requestedSlots = board?.requestedSlots || [];
  const canChangeDates = true;
  const openRequestSlots = useMemo(
    () => requestedSlots.filter((slot) => slot.slotStatus !== 'approved'),
    [requestedSlots]
  );
  const pendingSlots = useMemo(
    () => openRequestSlots.filter((slot) => slot.slotStatus === 'pending'),
    [openRequestSlots]
  );

  const calendarDays = useMemo(() => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  const monthStart = startOfMonth(currentMonth);
  const firstDayOfWeek = monthStart.getDay();

  const existingByDate = useMemo(() => {
    const map = new Map();
    for (const plan of existingPlans) {
      const d = plan.pickedDate;
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(plan);
    }
    return map;
  }, [existingPlans]);

  const slotsByDate = useMemo(() => {
    const map = new Map();
    for (const slot of openRequestSlots) {
      const d = slot.pickedDate;
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(slot);
    }
    return map;
  }, [openRequestSlots]);

  useLayoutEffect(() => {
    if (!contextMenu || !contextMenuRef.current) return;
    const menu = contextMenuRef.current;
    const pad = 8;
    const rect = menu.getBoundingClientRect();
    let left = contextMenu.x;
    let top = contextMenu.y;
    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (left < pad) left = pad;
    if (top + rect.height > window.innerHeight - pad) {
      top = contextMenu.y - rect.height;
    }
    if (top < pad) top = pad;
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - rect.height - pad);
    }
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }, [contextMenu]);

  useEffect(() => {
    if (!contextMenu) return undefined;
    const close = () => setContextMenu(null);
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const toggleSlot = useCallback((slot) => {
    if (slot.slotStatus !== 'pending') return;
    setSelectedSlots((prev) => {
      const next = new Set(prev);
      if (next.has(slot.slotKey)) next.delete(slot.slotKey);
      else next.add(slot.slotKey);
      return next;
    });
  }, []);

  const planManagerApproved = (plan) =>
    Number(plan?.managerApproval ?? plan?.manager_approval) === 1;

  const planCanReschedule = (plan) =>
    Boolean(plan) && plan.canReschedule !== false && !planManagerApproved(plan);

  const planFromMonthlyRequest = (plan) =>
    plan?.canRevise === true || Number(plan?.requestId) > 0;

  const planCanRevise = (plan) =>
    Boolean(plan) && !planManagerApproved(plan) && planFromMonthlyRequest(plan);

  const reviseDisabledReason = (plan) => {
    if (!plan) return 'This plan cannot be revised from Accept bookings';
    if (planManagerApproved(plan)) return 'Manager already approved this plan';
    if (!planFromMonthlyRequest(plan)) {
      return 'Only plans accepted from a monthly request can be revised here';
    }
    return 'Deactivate this plan and send it back to pending';
  };

  const openChangeDateForSlot = useCallback(
    (slot) => {
      if (!slot || slot.slotStatus !== 'pending' || !canChangeDates) return;
      setContextMenu(null);
      setChangeDateModal({ kind: 'pending', ...slot });
      setChangeDateValue(slot.pickedDate || '');
    },
    [canChangeDates]
  );

  const openChangeDateForPlan = useCallback((plan) => {
    if (!planCanReschedule(plan)) return;
    setContextMenu(null);
    setChangeDateModal({
      kind: 'accepted',
      planId: plan.id,
      pickedDate: plan.pickedDate,
      estateName: plan.estateName,
      missionLabel: plan.missionTypeId || 'plan',
      managerApproval: planManagerApproved(plan),
    });
    setChangeDateValue(plan.pickedDate || '');
  }, []);

  const openReviseForPlan = useCallback((plan) => {
    if (!planCanRevise(plan)) return;
    setContextMenu(null);
    setReviseTarget(plan);
  }, []);

  const handlePendingContextMenu = useCallback(
    (e, slot) => {
      e.preventDefault();
      e.stopPropagation();
      if (slot.slotStatus !== 'pending' || !canChangeDates) return;
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        target: { kind: 'pending', slot },
      });
    },
    [canChangeDates]
  );

  const handleExistingContextMenu = useCallback((e, plan) => {
    e.preventDefault();
    e.stopPropagation();
    if (!plan) return;
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      target: { kind: 'accepted', plan },
    });
  }, []);

  const closeChangeDateModal = () => {
    if (changingDate) return;
    setChangeDateModal(null);
    setChangeDateValue('');
  };

  const submitChangeDate = async () => {
    if (!changeDateModal) return;
    if (!canChangeDates) {
      toast.error('Date change is not available for this month.', {
        position: 'top-center',
      });
      return;
    }
    if (changeDateModal.kind === 'accepted' && changeDateModal.managerApproval) {
      toast.error('Manager already approved this plan, so it cannot be rescheduled here.', {
        position: 'top-center',
      });
      return;
    }
    const nextDate = String(changeDateValue || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      toast.error('Select a valid date.', { position: 'top-center' });
      return;
    }
    if (nextDate === changeDateModal.pickedDate) {
      toast.info('Date is unchanged.', { position: 'top-center' });
      closeChangeDateModal();
      return;
    }
    try {
      if (changeDateModal.kind === 'accepted') {
        const result = await changeAcceptedPlanDate({
          planId: changeDateModal.planId,
          pickedDate: nextDate,
        }).unwrap();
        const data = result?.data ?? result;
        toast.success(
          `Rescheduled plan #${changeDateModal.planId} from ${
            data?.previousPickedDate || changeDateModal.pickedDate
          } to ${nextDate}.`,
          { position: 'top-center' }
        );
      } else {
        const result = await changeLineDate({
          requestId: changeDateModal.requestId,
          lineId: changeDateModal.lineId,
          pickedDate: nextDate,
        }).unwrap();
        const data = result?.data ?? result;
        toast.success(
          `Moved request #${changeDateModal.requestId} from ${
            data?.previousPickedDate || changeDateModal.pickedDate
          } to ${nextDate}.`,
          { position: 'top-center' }
        );
        setSelectedSlots((prev) => {
          const next = new Set(prev);
          next.delete(changeDateModal.slotKey);
          return next;
        });
      }
      setChangeDateModal(null);
      setChangeDateValue('');
      await refetch();
      if (onApproved) await onApproved();
    } catch (e) {
      toast.error(e?.data?.message || e?.message || 'Failed to change date.', {
        position: 'top-center',
      });
    }
  };

  const closeReviseModal = () => {
    if (!revisingPlan) setReviseTarget(null);
  };

  const submitRevise = async () => {
    if (!reviseTarget) return;
    if (!planCanRevise(reviseTarget)) {
      toast.error(reviseDisabledReason(reviseTarget), {
        position: 'top-center',
      });
      return;
    }
    try {
      await reviseAcceptedPlan({ planId: reviseTarget.id }).unwrap();
      toast.success(
        `Plan #${reviseTarget.id} is pending again. Accept it to restore the same plan.`,
        { position: 'top-center' }
      );
      setReviseTarget(null);
      await refetch();
      if (onApproved) await onApproved();
    } catch (e) {
      toast.error(e?.data?.message || e?.message || 'Failed to revise plan.', {
        position: 'top-center',
      });
    }
  };

  const selectAllFiltered = useCallback(() => {
    const next = new Set();
    for (const slot of pendingSlots) {
      if (!filtersActive || itemMatchesFilters(slot, filters, estatePlantationMap, estateRegionMap)) {
        next.add(slot.slotKey);
      }
    }
    setSelectedSlots(next);
  }, [pendingSlots, filters, filtersActive, estatePlantationMap, estateRegionMap]);

  const clearSelection = useCallback(() => setSelectedSlots(new Set()), []);

  const selectedCount = selectedSlots.size;

  const runApprove = async () => {
    const payload = buildBulkApprovePayload(requestedSlots, selectedSlots);
    if (!payload.requestApprovals?.length) {
      toast.error('Nothing selected to approve.', { position: 'top-center' });
      return;
    }
    setBusy(true);
    try {
      const result = await bulkApprove(payload).unwrap();
      const data = result?.data ?? result;
      const created = data?.totalPlansCreated ?? 0;
      const approved = data?.approvedRequestCount ?? 0;
      toast.success(`Approved ${approved} request(s), created ${created} plan(s).`, {
        position: 'top-center',
      });
      setSelectedSlots(new Set());
      setConfirmAction(null);
      await refetch();
      if (onApproved) await onApproved();
    } catch (e) {
      toast.error(e?.data?.message || e?.message || 'Bulk approval failed.', {
        position: 'top-center',
      });
    } finally {
      setBusy(false);
    }
  };

  const runReject = async () => {
    const payload = buildBulkRejectPayload(requestedSlots, selectedSlots);
    if (!payload.requestRejections?.length) {
      toast.error('Nothing selected to reject.', { position: 'top-center' });
      return;
    }
    setBusy(true);
    try {
      const result = await bulkReject(payload).unwrap();
      const data = result?.data ?? result;
      const rejected = data?.totalSlotsRejected ?? 0;
      toast.success(`Rejected ${rejected} requested plan(s).`, {
        position: 'top-center',
      });
      setSelectedSlots(new Set());
      setConfirmAction(null);
      await refetch();
      if (onApproved) await onApproved();
    } catch (e) {
      toast.error(e?.data?.message || e?.message || 'Bulk rejection failed.', {
        position: 'top-center',
      });
    } finally {
      setBusy(false);
    }
  };

  const requestApproveConfirm = () => {
    if (selectedCount < 1 || busy) return;
    const payload = buildBulkApprovePayload(requestedSlots, selectedSlots);
    if (!payload.requestApprovals?.length) {
      toast.error('Nothing selected to approve.', { position: 'top-center' });
      return;
    }
    setConfirmAction('approve');
  };

  const requestRejectConfirm = () => {
    if (selectedCount < 1 || busy) return;
    const payload = buildBulkRejectPayload(requestedSlots, selectedSlots);
    if (!payload.requestRejections?.length) {
      toast.error('Nothing selected to reject.', { position: 'top-center' });
      return;
    }
    setConfirmAction('reject');
  };

  const closeConfirm = () => {
    if (!busy) setConfirmAction(null);
  };

  const plantationOptions = useMemo(() => {
    const byId = new Map();
    for (const estate of estates) {
      const id = estate?.plantation;
      const name = estate?.plantation_name;
      if (id == null || byId.has(Number(id))) continue;
      byId.set(Number(id), { id: Number(id), group: name || `Plantation #${id}` });
    }
    return Array.from(byId.values()).sort((a, b) =>
      String(a.group).localeCompare(String(b.group))
    );
  }, [estates]);

  const plantationScopedEstates = useMemo(() => {
    if (!filterPlantationIds.length) return estates;
    const selected = idSet(filterPlantationIds);
    return estates.filter((e) => selected.has(String(e.plantation)));
  }, [estates, filterPlantationIds]);

  const regionOptions = useMemo(() => {
    const byId = new Map();
    for (const estate of plantationScopedEstates) {
      const id = estate?.region;
      if (id == null || id === '' || byId.has(Number(id))) continue;
      byId.set(Number(id), {
        id: Number(id),
        group: estate.region_name || `Region #${id}`,
      });
    }
    return Array.from(byId.values()).sort((a, b) =>
      String(a.group).localeCompare(String(b.group))
    );
  }, [plantationScopedEstates]);

  const estateOptions = useMemo(() => {
    const regionSet = idSet(filterRegionIds);
    const list = filterRegionIds.length
      ? plantationScopedEstates.filter((e) => regionSet.has(String(e.region)))
      : plantationScopedEstates;
    return list
      .map((e) => ({
        id: e.id,
        group: e.region_name ? `${e.estate} · ${e.region_name}` : e.estate,
      }))
      .sort((a, b) => String(a.group).localeCompare(String(b.group)));
  }, [plantationScopedEstates, filterRegionIds]);

  const selectedPlantationOptions = useMemo(() => {
    const selected = idSet(filterPlantationIds);
    return plantationOptions.filter((opt) => selected.has(String(opt.id)));
  }, [plantationOptions, filterPlantationIds]);

  const selectedRegionOptions = useMemo(() => {
    const selected = idSet(filterRegionIds);
    return regionOptions.filter((opt) => selected.has(String(opt.id)));
  }, [regionOptions, filterRegionIds]);

  const selectedEstateOptions = useMemo(() => {
    const selected = idSet(filterEstateIds);
    return estateOptions.filter((opt) => selected.has(String(opt.id)));
  }, [estateOptions, filterEstateIds]);

  const missionOptions = useMemo(
    () =>
      missionTypes.map(({ mission_type_code, mission_type_name }) => ({
        id: mission_type_code,
        group: mission_type_name || mission_type_code,
      })),
    [missionTypes]
  );

  const cropOptions = useMemo(
    () => cropTypes.map((c) => ({ id: c.id, group: c.crop || c.crop_type || c.name || c.id })),
    [cropTypes]
  );

  const planCounts = useMemo(() => {
    const match = (item) =>
      !filtersActive || itemMatchesFilters(item, filters, estatePlantationMap, estateRegionMap);
    const matchedExisting = existingPlans.filter(match);
    const existing = matchedExisting.length;
    const monthlyExisting = matchedExisting.filter((plan) => planMonthlyRequestId(plan)).length;
    const bookingExisting = existing - monthlyExisting;
    const pending = openRequestSlots.filter(
      (slot) => slot.slotStatus === 'pending' && match(slot)
    ).length;
    const rejected = openRequestSlots.filter(
      (slot) => slot.slotStatus === 'rejected' && match(slot)
    ).length;
    return {
      existing,
      monthlyExisting,
      bookingExisting,
      pending,
      rejected,
      all: existing + pending + rejected,
    };
  }, [
    existingPlans,
    openRequestSlots,
    filters,
    filtersActive,
    estatePlantationMap,
    estateRegionMap,
  ]);

  if (isLoading && !board) {
    return (
      <div className="accept-monthly-board accept-monthly-loading">
        <Bars height="48" width="48" color="#003057" visible />
        <span>Loading accept board…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="accept-monthly-board">
        <div className="accept-monthly-alert" role="alert">
          Failed to load accept board.{' '}
          <button type="button" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const emptyBoard =
    (board.pendingSlotCount ?? 0) === 0 &&
    openRequestSlots.length === 0 &&
    existingPlans.length === 0;

  return (
    <div className="accept-monthly-board">
      <div className="form-section-top create-bookings-panel-connect accept-monthly-filters-panel">
      <div className="accept-monthly-actions-row">
        <div className="mission-type-controls accept-monthly-inline-filter">
          <label htmlFor="accept-filter-plantation">Plantation</label>
          <CustomDropdown
            isMulti
            options={plantationOptions}
            selectedValues={selectedPlantationOptions}
            allLabel="All plantations"
            onSelect={(vals) => {
              const ids = (vals || []).map((opt) => opt.id);
              setFilterPlantationIds(ids);
              if (!ids.length) return;
              const allowedPlantations = idSet(ids);
              const allowedRegions = new Set(
                estates
                  .filter((e) => allowedPlantations.has(String(e.plantation)))
                  .map((e) => String(e.region))
              );
              setFilterRegionIds((prev) => prev.filter((regionId) => allowedRegions.has(String(regionId))));
              setFilterEstateIds((prev) =>
                prev.filter((estateId) =>
                  allowedPlantations.has(String(estatePlantationMap.get(Number(estateId))))
                )
              );
            }}
          />
        </div>
        <div className="mission-type-controls accept-monthly-inline-filter">
          <label htmlFor="accept-filter-region">Region</label>
          <CustomDropdown
            isMulti
            options={regionOptions}
            selectedValues={selectedRegionOptions}
            allLabel="All regions"
            onSelect={(vals) => {
              const ids = (vals || []).map((opt) => opt.id);
              setFilterRegionIds(ids);
              if (!ids.length) return;
              const allowed = idSet(ids);
              setFilterEstateIds((prev) =>
                prev.filter((estateId) => allowed.has(String(estateRegionMap.get(Number(estateId)))))
              );
            }}
          />
        </div>
        <div className="mission-type-controls accept-monthly-inline-filter">
          <label htmlFor="accept-filter-estate">Estate</label>
          <CustomDropdown
            isMulti
            options={estateOptions}
            selectedValues={selectedEstateOptions}
            allLabel="All estates"
            onSelect={(vals) => setFilterEstateIds((vals || []).map((opt) => opt.id))}
          />
        </div>
        <div className="mission-type-controls accept-monthly-inline-filter">
          <label htmlFor="accept-filter-mission">Mission</label>
          <CustomDropdown
            options={[ALL_MISSIONS, ...missionOptions]}
            onSelect={(val) => setFilterMission(val?.id ? val : null)}
            selectedValue={filterMission || ALL_MISSIONS}
          />
        </div>
        <div className="mission-type-controls accept-monthly-inline-filter">
          <label htmlFor="accept-filter-crop">Crop</label>
          <CustomDropdown
            options={[ALL_CROPS, ...cropOptions]}
            onSelect={(val) => setFilterCrop(val?.id ? val : null)}
            selectedValue={filterCrop || ALL_CROPS}
          />
        </div>
        <button type="button" className="accept-monthly-mark-btn" onClick={selectAllFiltered}>
          Select
        </button>
        <button type="button" className="accept-monthly-mark-btn secondary" onClick={clearSelection}>
          Clear
        </button>
        <button
          type="button"
          className="accept-monthly-mark-btn approve"
          disabled={selectedCount < 1 || busy}
          onClick={requestApproveConfirm}
          title={busy && confirmAction === 'approve' ? 'Approving…' : `Approve selected (${selectedCount})`}
        >
          {busy && confirmAction === 'approve' ? '…' : `Approve (${selectedCount})`}
        </button>
        <button
          type="button"
          className="accept-monthly-mark-btn reject"
          disabled={selectedCount < 1 || busy}
          onClick={requestRejectConfirm}
          title={busy && confirmAction === 'reject' ? 'Rejecting…' : `Reject selected (${selectedCount})`}
        >
          {busy && confirmAction === 'reject' ? '…' : `Reject (${selectedCount})`}
        </button>
        {isFetching ? (
          <div className="accept-monthly-loading-bar">
            <Bars height="22" width="22" color="#003057" visible />
          </div>
        ) : null}
      </div>

      <div className="accept-monthly-meta-bar">
        <div className="accept-monthly-legend">
          <span className="legend all" title="Existing + pending + rejected for current filters">
            All plans <strong>{planCounts.all}</strong>
          </span>
          <span className="legend existing">
            Existing plan <strong>{planCounts.existing}</strong>
          </span>
          <span className="legend monthly-source" title="Accepted from a monthly plan request">
            Monthly request <strong>{planCounts.monthlyExisting}</strong>
          </span>
          <span className="legend booking-source" title="Created from Add and Manage Bookings">
            Booking <strong>{planCounts.bookingExisting}</strong>
          </span>
          <span className="legend pending">
            Pending request <strong>{planCounts.pending}</strong>
          </span>
          <span className="legend rejected">
            Rejected <strong>{planCounts.rejected}</strong>
          </span>
          <span className="legend hint">
            Right-click pending → Change date. Right-click existing → Change date. Revise is for monthly-request plans until manager approval
          </span>
        </div>
      </div>
      </div>

      {emptyBoard ? (
        <div className="accept-monthly-empty-hint">
          No open monthly plan requests for {yearMonth}.
        </div>
      ) : null}

      <div className="calendar-section-bottom accept-monthly-calendar-section">
        <div className="booking-calender-wrapper">
          <div className="booking-calender-container">
            <div className="booking-calender-header">
              <button
                type="button"
                className="booking-calender-nav-btn"
                onClick={() => onMonthChange(addMonths(currentMonth, -1))}
                aria-label="Previous month"
              >
                ‹
              </button>
              <h2 className="booking-calender-title">{format(currentMonth, 'MMMM yyyy')}</h2>
              <button
                type="button"
                className="booking-calender-nav-btn"
                onClick={() => onMonthChange(addMonths(currentMonth, 1))}
                aria-label="Next month"
              >
                ›
              </button>
            </div>
            <div className="booking-calender-holiday-legend" aria-label="Holiday legend">
              <span className="booking-calender-holiday-legend-item mercantile">Statutory</span>
              <span className="booking-calender-holiday-legend-item poya">Poya</span>
              <span className="booking-calender-holiday-legend-item special">Special</span>
            </div>
            <div className="booking-calender-weekday-headers">
              {weekDays.map((d) => (
                <div key={d} className="booking-calender-weekday-header">
                  {d}
                </div>
              ))}
            </div>
            <div className="booking-calender-grid">
              {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                <div key={`pad-${i}`} className="booking-calender-day-empty" />
              ))}
              {calendarDays.map((day) => {
                const dateKey = format(day, 'yyyy-MM-dd');
                const existingRaw = existingByDate.get(dateKey) || [];
                const slotsRaw = sortSlotsForCellDisplay(slotsByDate.get(dateKey) || []);
                const existing = filtersActive
                  ? existingRaw.filter((plan) =>
                      itemMatchesFilters(plan, filters, estatePlantationMap, estateRegionMap)
                    )
                  : existingRaw;
                const slots = filtersActive
                  ? slotsRaw.filter((slot) =>
                      itemMatchesFilters(slot, filters, estatePlantationMap, estateRegionMap)
                    )
                  : slotsRaw;
                const holidayMeta = holidayMetaByDate[dateKey];
                const holidayTitle = holidayHoverText(holidayMeta);
                const dayClasses = [
                  'booking-calender-day',
                  !isSameMonth(day, currentMonth) ? 'booking-calender-day-other-month' : '',
                  holidayCellClass(holidayMeta?.type),
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <div key={dateKey} className={dayClasses} title={holidayTitle || undefined}>
                    <div className="booking-calender-day-header">
                      <div className="booking-calender-day-number">{format(day, 'd')}</div>
                      {(existing.length > 0 || slots.length > 0) && (
                        <div className="booking-calender-day-count">
                          ({existing.length + slots.length})
                        </div>
                      )}
                    </div>
                    {holidayMeta ? (
                      <div
                        className={`booking-calender-holiday-badge booking-calender-holiday-badge-${holidayMeta.type}`}
                        title={holidayTitle}
                      >
                        {holidayMeta.description || holidayTypeShortLabel(holidayMeta.type)}
                      </div>
                    ) : null}
                    <div className="booking-calender-tasks accept-monthly-tasks">
                      {existing.map((plan) => {
                        const sourceLabel = planSourceLabel(plan);
                        const fromMonthly = Boolean(planMonthlyRequestId(plan));
                        const planTitle = planManagerApproved(plan)
                          ? `Existing plan #${plan.id} · ${plan.pickedDate} · ${sourceLabel} · Manager approved`
                          : planCanRevise(plan)
                            ? `Existing plan #${plan.id} · ${plan.pickedDate} · ${sourceLabel} · Right-click to change date or revise`
                            : `Existing plan #${plan.id} · ${plan.pickedDate} · ${sourceLabel} · Right-click to change date`;
                        return (
                          <div
                            key={`ex-${plan.id}`}
                            className={[
                              'booking-calender-task',
                              'accept-monthly-task-existing',
                              fromMonthly
                                ? 'accept-monthly-task-from-request'
                                : 'accept-monthly-task-from-booking',
                            ].join(' ')}
                            title={planTitle}
                            onContextMenu={(e) => handleExistingContextMenu(e, plan)}
                          >
                            <span className="booking-calender-task-estate">
                              {plan.estateName} - ID: {plan.id}
                            </span>
                            <span className="accept-monthly-task-source">{sourceLabel}</span>
                          </div>
                        );
                      })}
                      {slots.map((slot) => {
                        const isSelected = selectedSlots.has(slot.slotKey);
                        const isPending = slot.slotStatus === 'pending';
                        const matches = itemMatchesFilters(slot, filters, estatePlantationMap, estateRegionMap);
                        const cls = [
                          'booking-calender-task',
                          'accept-monthly-task-requested',
                          `accept-monthly-task-${slot.slotStatus || 'pending'}`,
                          filtersActive && matches && isPending ? 'accept-monthly-task-filtered' : '',
                          isSelected ? 'accept-monthly-task-selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ');
                        const slotLabel = `${slot.estateName} - ${slot.missionLabel}`;
                        const slotSource = `Monthly request #${slot.requestId}`;
                        const slotTitle =
                          isPending && canChangeDates
                            ? `${slotSource} · ${slot.pickedDate} · Right-click to change date`
                            : `${slotSource} · ${slot.pickedDate}`;

                        if (!isPending) {
                          return (
                            <div key={slot.slotKey} className={cls} title={slotTitle}>
                              <span className="booking-calender-task-estate">{slotLabel}</span>
                              <span className="accept-monthly-task-source">{slotSource}</span>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={slot.slotKey}
                            type="button"
                            className={cls}
                            onClick={() => toggleSlot(slot)}
                            onContextMenu={(e) => handlePendingContextMenu(e, slot)}
                            title={slotTitle}
                          >
                            <span className="booking-calender-task-estate">{slotLabel}</span>
                            <span className="accept-monthly-task-source">{slotSource}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {contextMenu ? (
        <div
          ref={contextMenuRef}
          className="accept-monthly-context-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="accept-monthly-context-item"
            role="menuitem"
            disabled={
              contextMenu.target?.kind === 'accepted' &&
              !planCanReschedule(contextMenu.target.plan)
            }
            onClick={() => {
              if (contextMenu.target?.kind === 'accepted') {
                openChangeDateForPlan(contextMenu.target.plan);
              } else {
                openChangeDateForSlot(contextMenu.target?.slot);
              }
            }}
          >
            Change date
          </button>
          {contextMenu.target?.kind === 'accepted' ? (
            <button
              type="button"
              className="accept-monthly-context-item"
              role="menuitem"
              disabled={!planCanRevise(contextMenu.target.plan)}
              title={reviseDisabledReason(contextMenu.target.plan)}
              onClick={() => openReviseForPlan(contextMenu.target.plan)}
            >
              Revise
            </button>
          ) : null}
        </div>
      ) : null}

      {changeDateModal ? (
        <div className="plan-popup-overlay" onClick={closeChangeDateModal}>
          <div className="plan-popup-container" onClick={(e) => e.stopPropagation()}>
            <div className="plan-popup-header">
              <h3>
                {changeDateModal.kind === 'accepted'
                  ? 'Reschedule accepted plan'
                  : 'Change requested date'}
              </h3>
              <button
                type="button"
                className="plan-popup-close"
                onClick={closeChangeDateModal}
                aria-label="Close"
                disabled={changingDate}
              >
                ×
              </button>
            </div>
            <div className="plan-popup-content">
              <p className="plan-popup-message">
                {changeDateModal.kind === 'accepted' ? (
                  <>
                    Move accepted plan <strong>#{changeDateModal.planId}</strong> (
                    {changeDateModal.estateName}) within <strong>{yearMonth}</strong>.
                  </>
                ) : (
                  <>
                    Move pending request <strong>#{changeDateModal.requestId}</strong> (
                    {changeDateModal.estateName} · {changeDateModal.missionLabel}) within{' '}
                    <strong>{yearMonth}</strong>.
                  </>
                )}
              </p>
              <div className="accept-monthly-change-date-field">
                <label htmlFor="accept-change-date-input">New date</label>
                <input
                  id="accept-change-date-input"
                  type="date"
                  value={changeDateValue}
                  min={dateBounds.min}
                  max={dateBounds.max}
                  onChange={(e) => setChangeDateValue(e.target.value)}
                  disabled={changingDate}
                />
                <span className="accept-monthly-change-date-hint">
                  Current: {changeDateModal.pickedDate}
                </span>
              </div>
            </div>
            <div className="plan-popup-footer">
              <div className="plan-popup-actions">
                <button
                  type="button"
                  className="plan-popup-cancel-btn"
                  onClick={closeChangeDateModal}
                  disabled={changingDate}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="plan-popup-create-btn"
                  onClick={submitChangeDate}
                  disabled={changingDate || !changeDateValue}
                >
                  {changingDate ? 'Saving…' : 'Save date'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {reviseTarget ? (
        <div className="plan-popup-overlay" onClick={closeReviseModal}>
          <div className="plan-popup-container" onClick={(e) => e.stopPropagation()}>
            <div className="plan-popup-header">
              <h3>Revise accepted plan</h3>
              <button
                type="button"
                className="plan-popup-close"
                onClick={closeReviseModal}
                aria-label="Close"
                disabled={revisingPlan}
              >
                ×
              </button>
            </div>
            <div className="plan-popup-content">
              <p className="plan-popup-message">
                Send plan <strong>#{reviseTarget.id}</strong> ({reviseTarget.estateName}) back to
                pending? Source: {planSourceLabel(reviseTarget)}. The created plan will be
                deactivated. If you accept it again, the same plan will be restored.
              </p>
            </div>
            <div className="plan-popup-footer">
              <div className="plan-popup-actions">
                <button
                  type="button"
                  className="plan-popup-cancel-btn"
                  onClick={closeReviseModal}
                  disabled={revisingPlan}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="plan-popup-create-btn"
                  onClick={submitRevise}
                  disabled={revisingPlan}
                >
                  {revisingPlan ? 'Revising…' : 'Revise'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {confirmAction ? (
        <div className="plan-popup-overlay" onClick={closeConfirm}>
          <div className="plan-popup-container" onClick={(e) => e.stopPropagation()}>
            <div className="plan-popup-header">
              <h3>{confirmAction === 'approve' ? 'Approve selected plans' : 'Reject selected plans'}</h3>
              <button
                type="button"
                className="plan-popup-close"
                onClick={closeConfirm}
                aria-label="Close"
                disabled={busy}
              >
                ×
              </button>
            </div>
            <div className="plan-popup-content">
              <p className="plan-popup-message">
                {confirmAction === 'approve' ? (
                  <>
                    Approve <strong>{selectedCount}</strong> selected requested plan
                    {selectedCount === 1 ? '' : 's'}? This will create booking plan
                    {selectedCount === 1 ? '' : 's'} for operations.
                  </>
                ) : (
                  <>
                    Reject <strong>{selectedCount}</strong> selected requested plan
                    {selectedCount === 1 ? '' : 's'}? Rejected items will not be created as bookings.
                  </>
                )}
              </p>
            </div>
            <div className="plan-popup-footer">
              <div className="plan-popup-actions">
                <button
                  type="button"
                  className="plan-popup-cancel-btn"
                  onClick={closeConfirm}
                  disabled={busy}
                >
                  Cancel
                </button>
                {confirmAction === 'approve' ? (
                  <button
                    type="button"
                    className="plan-popup-create-btn"
                    onClick={runApprove}
                    disabled={busy}
                  >
                    {busy ? 'Approving…' : 'Approve'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="plan-popup-danger-btn"
                    onClick={runReject}
                    disabled={busy}
                  >
                    {busy ? 'Rejecting…' : 'Reject'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
