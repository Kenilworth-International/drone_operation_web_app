import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import '../../../styles/dayendprocess.css';
import { FaCalendarAlt, FaArrowCircleDown, FaArrowCircleUp, FaCheck, FaTimes, FaMinus, FaPaperPlane } from 'react-icons/fa';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { Bars } from 'react-loader-spinner';
import { useAppDispatch } from '../../../store/hooks';
import { toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  dayEndProcessApi,
  useLazyGetCancelReasonsQuery,
  useCancelTaskMutation,
  useClearOpsCancelMutation,
  useResetPilotCancelMutation,
  useLazyGetDayOverviewQuery,
  useLazyGetMonthDateColorsQuery,
  useLazyGetDayEndPlanSummaryQuery,
  useLazyGetDayEndTasksByPlanAndFieldQuery,
  useSubmitDayEndDjiRecordMutation,
  useUpdateDayEndOpsApprovalMutation,
  useLazyGetDayEndFlagReasonsQuery,
  useLazyGetDayEndTaskFlagQuery,
  useSubmitDayEndTaskFlagMutation,
} from '../../../api/services NodeJs/dayEndProcessApi';
import {
  useGetPlanOpsEmailSettingsQuery,
  useSendPlanOpsEmailNowMutation,
} from '../../../api/services NodeJs/planOpsEmailApi';
import { getResourceUrl } from '../../../utils/resourceUrls';
import { useGetMyPermissionsQuery } from '../../../api/services NodeJs/featurePermissionsApi';
import { FEATURE_CODES } from '../../../utils/featurePermissions';
import { isInternalDeveloper } from '../../../utils/authUtils';
import { useConfirmDialog } from '../../../components/ConfirmDialog';

const CustomDateInput = React.forwardRef(({ value, onClick, onClear, placeholder, prefix }, ref) => (
  <button
    type="button"
    className="dep-hdr-control"
    ref={ref}
    onClick={onClick}
    aria-label={prefix || 'Select date'}
  >
    {prefix ? <span className="dep-hdr-control-prefix">{prefix}</span> : null}
    <span className={`dep-hdr-control-value${!value ? ' is-placeholder' : ''}`}>
      {value || placeholder || ''}
    </span>
    {value && onClear ? (
      <span
        role="button"
        tabIndex={0}
        className="dep-hdr-date-clear"
        aria-label="Clear date"
        title="Clear date (show whole month)"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClear();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onClear();
          }
        }}
      >
        ×
      </span>
    ) : null}
    <FaCalendarAlt className="dep-hdr-control-icon" aria-hidden />
  </button>
));

/** DJI field area below this ratio of pilot field area requires a partial (flag h) cancel reason. */
const PARTIAL_DJI_AREA_RATIO = 0.7;

/** True when value is a finite number greater than zero (empty / 0 not allowed). */
const hasRequiredPositiveNumber = (value) => {
  const n = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) && n > 0;
};

const EMPTY_DJI_DATA = {
  dji_field_area: '',
  dji_spraying_area: '',
};

/** Pilot app values that can be copied into the ops room DJI inputs. */
const PILOT_TO_DJI_FIELDS = [
  ['task_fieldArea', 'dji_field_area'],
  ['task_sprayedArea', 'dji_spraying_area'],
];

/** DJI sprayed liters = DJI field area × this (the backend applies the same rule). */
const DJI_LITRES_PER_HA = 150;

const calcDjiSprayedLitres = (fieldArea) => {
  const n = Number(String(fieldArea ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n * DJI_LITRES_PER_HA * 100) / 100 : 0;
};

const DJI_MAP_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.jfif,.png,.gif,.webp';
const DJI_MAP_MAX_BYTES = 50 * 1024 * 1024;

const DayEndProcess = () => {
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const dispatch = useAppDispatch();
  const [askConfirm, confirmDialog] = useConfirmDialog();
  const [missions, setMissions] = useState([]);
  const [selectedMission, setSelectedMission] = useState(null);
  const [expandedDivisions, setExpandedDivisions] = useState([]);
  const [loadingMissions, setLoadingMissions] = useState(false);
  const [loadingMissionDetails, setLoadingMissionDetails] = useState(false);
  const [fieldTasks, setFieldTasks] = useState({});
  const [loadingFields, setLoadingFields] = useState({});
  const [expandedFields, setExpandedFields] = useState([]);
  const today = new Date();
  const [selectedMonth, setSelectedMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  /** Optional day filter within the month (null = whole month). */
  const [filterDate, setFilterDate] = useState(null);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [dateColorMap, setDateColorMap] = useState({});
  /** @deprecated kept as alias for older refresh call sites */
  const selectedDate = filterDate || selectedMonth;
  const [showTaskPopup, setShowTaskPopup] = useState(false);
  const [currentTask, setCurrentTask] = useState(null);
  const [currentField, setCurrentField] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [taskLoading, setTaskLoading] = useState(null); // Track which task is loading
  const userData = JSON.parse(localStorage.getItem('userData')) || {};
  const userId = userData?.id || null;
  const isDeveloper = isInternalDeveloper(userData);
  const { data: featurePermissionsData = {} } = useGetMyPermissionsQuery(undefined, {
    skip: !userId,
  });

  const checkFeatureAccess = (featureCode) => {
    if (isDeveloper) return true;
    if (!featurePermissionsData || typeof featurePermissionsData !== 'object') return false;
    if (featurePermissionsData.features && featurePermissionsData.features[featureCode] === true) {
      return true;
    }
    const categories = featurePermissionsData.categories || featurePermissionsData;
    for (const category in categories) {
      if (category === 'paths' || category === 'features') continue;
      const categoryData = categories[category];
      if (Array.isArray(categoryData) && categoryData.includes(featureCode)) {
        return true;
      }
    }
    return false;
  };

  const showDirOpsApprovalFeature = checkFeatureAccess(FEATURE_CODES.DAY_END_DIR_OPS_APPROVAL);

  const [selectedMissionId, setSelectedMissionId] = useState(null);
  const [djiData, setDjiData] = useState(EMPTY_DJI_DATA);
  const [djiMapFile, setDjiMapFile] = useState(null);
  const [djiMapPreview, setDjiMapPreview] = useState(null);
  const [usePilotImageAsMap, setUsePilotImageAsMap] = useState(false);
  const [pilotDataApplied, setPilotDataApplied] = useState(false);

  useEffect(() => {
    if (!djiMapFile) {
      setDjiMapPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(djiMapFile);
    setDjiMapPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [djiMapFile]);

  const [fetchDayOverview] = useLazyGetDayOverviewQuery();
  const [fetchMonthDateColors] = useLazyGetMonthDateColorsQuery();
  const [fetchPlanSummary] = useLazyGetDayEndPlanSummaryQuery();

  const formatMonthKey = (date) => {
    if (!date) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  };

  const formatDayKey = (date) => (date ? date.toLocaleDateString('en-CA') : null);

  const formatPlanHa = (area) => {
    const n = Number(area);
    if (!Number.isFinite(n) || n <= 0) return '0.00';
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const mapOverviewPlans = (allPlans) =>
    (allPlans || []).map((plan) => ({
      id: plan.id,
      group: `${plan.estate}(${plan.estate_id}) - ${formatPlanHa(plan.area)} Ha`,
      picked_date: plan.picked_date || null,
      area: Number(plan.area) || 0,
      completed: Number(plan.completed) === 1 ? 1 : 0,
      activated: Number(plan.activated) === 0 ? 0 : 1,
      team_assigned: Number(plan.team_assigned) === 0 ? 0 : 1,
      operator_name: plan.operator_name,
      operator_date: plan.operator_date || null,
      ops_email_sent_at: plan.ops_email_sent_at || null,
      ops_email_status: plan.ops_email_status || null,
      total_sub_task: plan.total_sub_task,
      total_sub_task_ops_room_approved_subs: plan.total_sub_task_ops_room_approved_subs,
      total_sub_task_ops_room_pending_subs: plan.total_sub_task_ops_room_pending_subs,
      total_sub_task_ops_room_rejected_subs: plan.total_sub_task_ops_room_rejected_subs,
      completionStats: {
        totalFields: Number(plan.completionStats?.totalFields) || 0,
        completedFields: Number(plan.completionStats?.completedFields) || 0,
        pendingFields: Number(plan.completionStats?.pendingFields) || 0,
        canceledFields: Number(plan.completionStats?.canceledFields) || 0,
        resolvedFields: Number(plan.completionStats?.resolvedFields) || 0,
        completionPercentage: Number(plan.completionStats?.completionPercentage) || 0,
        cancelPercentage: Number(plan.completionStats?.cancelPercentage) || 0,
        resolvedPercentage: Number(plan.completionStats?.resolvedPercentage) || 0,
      },
    }));

  const loadMonthDateColors = async (monthDate) => {
    try {
      const month = formatMonthKey(monthDate || selectedMonth);
      const result = await fetchMonthDateColors({ month });
      if (result.error) {
        setDateColorMap({});
        return;
      }
      const map = {};
      (result.data || []).forEach((row) => {
        if (row?.date) map[row.date] = row.color;
      });
      setDateColorMap(map);
    } catch {
      setDateColorMap({});
    }
  };

  const loadPlans = async ({
    monthDate = selectedMonth,
    dayDate = filterDate,
    status = statusFilter,
  } = {}) => {
    setMissions([]);
    setSelectedMission(null);
    setSelectedMissionId(null);
    setExpandedDivisions([]);
    setExpandedFields([]);
    setFieldTasks({});
    setTaskCancelStatusMap({});
    setLoadingFields({});
    setLoadingMissions(true);
    try {
      const month = formatMonthKey(monthDate);
      const date = dayDate ? formatDayKey(dayDate) : undefined;
      const overviewResult = await fetchDayOverview({ month, date, status });
      if (overviewResult.error) {
        console.error('Error fetching day overview:', overviewResult.error);
        setMissions([]);
        return;
      }
      setMissions(mapOverviewPlans(overviewResult.data || []));
      await loadMonthDateColors(monthDate);
    } catch (error) {
      toast.error('Failed to load plans. Please try again.');
      console.error(error);
      setMissions([]);
    } finally {
      setLoadingMissions(false);
    }
  };
  const [fetchTasksByPlanAndField] = useLazyGetDayEndTasksByPlanAndFieldQuery();
  const [submitDjiRecord] = useSubmitDayEndDjiRecordMutation();
  const [updateOpsApproval] = useUpdateDayEndOpsApprovalMutation();
  const [sendPlanOpsEmailNow] = useSendPlanOpsEmailNowMutation();
  const { data: opsEmailSettings } = useGetPlanOpsEmailSettingsQuery();
  const showOpsManualSend = opsEmailSettings?.showManualSend !== false;
  const [sendingOpsEmailPlanId, setSendingOpsEmailPlanId] = useState(null);
  const [fetchFlagReasons] = useLazyGetDayEndFlagReasonsQuery();
  const [fetchTaskFlag] = useLazyGetDayEndTaskFlagQuery();
  const [submitTaskFlag] = useSubmitDayEndTaskFlagMutation();

  // Cancel task state
  const [triggerCancelReasons, { data: cancelReasons = [] }] = useLazyGetCancelReasonsQuery();
  const [cancelTask] = useCancelTaskMutation();
  const [clearOpsCancel] = useClearOpsCancelMutation();
  const [resetPilotCancel] = useResetPilotCancelMutation();
  const [showCancelPopup, setShowCancelPopup] = useState(false);
  /** 'direct' = Cancel Task button (flags c + h, filterable); 'partial' = task popup below 70% (flag h only). */
  const [cancelPopupMode, setCancelPopupMode] = useState('direct');
  const [cancelReasonFlagFilter, setCancelReasonFlagFilter] = useState('');
  const [cancelTaskId, setCancelTaskId] = useState(null);
  const [cancelFieldId, setCancelFieldId] = useState(null);
  const [selectedCancelReason, setSelectedCancelReason] = useState(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [removeOpsCancelConfirm, setRemoveOpsCancelConfirm] = useState(null);
  // Cancel status map: { task_id: { com_naration, cancel_reason_text } }
  const [taskCancelStatusMap, setTaskCancelStatusMap] = useState({});
  // State for image modal
  const [selectedImage, setSelectedImage] = useState(null);
  const [rotation, setRotation] = useState(0);
  const [showReportPopup, setShowReportPopup] = useState(false);
  const [reportReasons, setReportReasons] = useState([]);
  const [selectedReportReasons, setSelectedReportReasons] = useState([]);
  const [reportDescription, setReportDescription] = useState('');
  const [existingReportData, setExistingReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportSubmitting, setReportSubmitting] = useState(false);

  // Helper function to update report data after submission
  const updateReportDataAfterSubmission = async (taskId) => {
    try {
      const reportResult = await fetchTaskFlag(taskId);
      const reportRes = reportResult.data;
      if (reportRes?.flags?.length > 0) {
        setExistingReportData(reportRes.flags[0]);
      }
    } catch (e) {
      console.error('Error fetching updated report data:', e);
    }
  };


  // Fetch cancel status for all tasks in a plan
  const fetchCancelStatus = async (planId) => {
    try {
      const result = await dispatch(
        dayEndProcessApi.endpoints.getTasksCancelStatus.initiate({ planId }, { forceRefetch: true })
      );
      if (result.data) {
        const normalized = {};
        Object.entries(result.data).forEach(([key, value]) => {
          normalized[Number(key)] = value;
        });
        setTaskCancelStatusMap(normalized);
      }
    } catch (e) {
      console.error('Error fetching cancel status:', e);
    }
  };

  const isOpsCancelEditMode = (taskId) => {
    const id = taskId ?? cancelTaskId;
    return Number(taskCancelStatusMap[id]?.ops_cancel_id) > 0;
  };

  const loadCancelReasonsForPopup = useCallback(
    (mode, flagFilter = '') => {
      if (mode === 'partial') {
        triggerCancelReasons({ reasonFlag: 'h' }, false);
        return;
      }
      if (flagFilter === 'c' || flagFilter === 'h') {
        triggerCancelReasons({ reasonFlag: flagFilter }, false);
        return;
      }
      triggerCancelReasons({}, false);
    },
    [triggerCancelReasons]
  );

  const handleCancelReasonFlagFilterChange = (e) => {
    const value = e.target.value;
    setCancelReasonFlagFilter(value);
    loadCancelReasonsForPopup('direct', value);
    if (!isOpsCancelEditMode()) {
      setSelectedCancelReason(null);
    }
  };

  const handleCancelReasonSelect = (reasonId) => {
    const reasonNum = Number(reasonId);
    if (!Number.isFinite(reasonNum) || reasonNum <= 0) return;
    if (Number(selectedCancelReason) === reasonNum) {
      setSelectedCancelReason(null);
      return;
    }
    setSelectedCancelReason(reasonNum);
  };

  const mapTasksResponse = (response, fieldId, missionId, previousTasks = []) => ({
    tasks: (response?.tasks || []).map((task) => {
      const previousTask = previousTasks.find((t) => t.task_id === task.task_id);
      return {
        ...task,
        expanded: previousTask ? previousTask.expanded : false,
        task_image: task.task_image ? `${task.task_image}?${Date.now()}` : null,
        dji_image: task.dji_image ? `${task.dji_image}?${Date.now()}` : null,
      };
    }),
    field_id: fieldId,
    mission_id: missionId,
  });

  const refreshDayProgressStats = async () => {
    try {
      const month = formatMonthKey(selectedMonth);
      const date = filterDate ? formatDayKey(filterDate) : undefined;
      const overviewResult = await fetchDayOverview({ month, date, status: statusFilter });
      if (overviewResult.error) return null;
      const allPlans = overviewResult.data || [];
      setMissions((prev) =>
        prev.map((mission) => {
          const updated = allPlans.find((p) => Number(p.id) === Number(mission.id));
          if (!updated?.completionStats) return mission;
          return {
            ...mission,
            completed: updated.completed ?? mission.completed,
            area: Number(updated.area) || mission.area,
            group: updated.estate
              ? `${updated.estate}(${updated.estate_id}) - ${formatPlanHa(updated.area)} Ha`
              : mission.group,
            completionStats: {
              totalFields: Number(updated.completionStats.totalFields) || 0,
              completedFields: Number(updated.completionStats.completedFields) || 0,
              pendingFields: Number(updated.completionStats.pendingFields) || 0,
              resolvedFields: Number(updated.completionStats.resolvedFields) || 0,
              resolvedPercentage: Number(updated.completionStats.resolvedPercentage) || 0,
              canceledFields: Number(updated.completionStats.canceledFields) || 0,
              completionPercentage: Number(updated.completionStats.completionPercentage) || 0,
              cancelPercentage: Number(updated.completionStats.cancelPercentage) || 0,
            },
          };
        })
      );
      return allPlans;
    } catch (e) {
      console.error('Error refreshing day progress stats:', e);
      return null;
    }
  };

  const refreshAfterCancelChange = async () => {
    if (selectedMission) {
      await fetchCancelStatus(selectedMission.id);
    }
    if (cancelFieldId && selectedMission) {
      const taskResult = await fetchTasksByPlanAndField(
        { planId: selectedMission.id, fieldId: cancelFieldId },
        false
      );
      if (taskResult.data) {
        const previousTasks = fieldTasks[cancelFieldId]?.tasks || [];
        setFieldTasks((prev) => ({
          ...prev,
          [cancelFieldId]: mapTasksResponse(
            taskResult.data,
            cancelFieldId,
            selectedMission.id,
            previousTasks
          ),
        }));
      }
    }
    await refreshDayProgressStats();
  };

  const handleRemoveOpsCancelClick = () => {
    if (!cancelTaskId) return;
    const currentReason =
      taskCancelStatusMap[cancelTaskId]?.ops_cancel_reason ||
      getCancelReasonText(taskCancelStatusMap[cancelTaskId]?.ops_cancel_id);
    setRemoveOpsCancelConfirm({ currentReason: currentReason || null });
  };

  const confirmRemoveOpsCancel = async () => {
    if (!cancelTaskId) return;

    setCancelSubmitting(true);
    try {
      const res = await clearOpsCancel({ taskId: cancelTaskId }).unwrap();
      toast.success(res?.message || 'Ops cancel reason cleared successfully');
      setRemoveOpsCancelConfirm(null);
      setShowCancelPopup(false);
      setSelectedCancelReason(null);
      await refreshAfterCancelChange();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to remove ops cancel reason');
    } finally {
      setCancelSubmitting(false);
    }
  };

  // Cancel task handlers
  const getPilotSuggestedReason = (taskId) => {
    const info = taskCancelStatusMap[taskId] || {};
    const partialId = Number(info.pilot_partial_id) || 0;
    if (partialId > 0) {
      return {
        id: partialId,
        text: String(info.pilot_partial_reason || '').trim(),
        kind: 'partial',
      };
    }
    const cancelId = Number(info.pilot_cancel_id) || 0;
    if (cancelId > 0) {
      return {
        id: cancelId,
        text: String(info.pilot_cancel_reason || '').trim(),
        kind: 'cancel',
      };
    }
    return null;
  };

  const handleCancelTaskClick = (fieldId, task) => {
    setCancelPopupMode('direct');
    setCancelReasonFlagFilter('');
    loadCancelReasonsForPopup('direct', '');
    setCancelTaskId(task.task_id);
    setCancelFieldId(fieldId);
    // Prefer existing ops reason; otherwise pre-select the pilot's partial/cancel reason
    const cancelInfo = taskCancelStatusMap[task.task_id];
    const existingOps = cancelInfo ? Number(cancelInfo.ops_cancel_id) : 0;
    if (existingOps > 0) {
      setSelectedCancelReason(existingOps);
    } else {
      const pilotSuggested = getPilotSuggestedReason(task.task_id);
      setSelectedCancelReason(pilotSuggested?.id || null);
    }
    setShowCancelPopup(true);
  };

  // Clear pilot cancel / wrong submission and return task to pilot pending
  const handleResetPilotCancel = async (fieldId, task) => {
    const ok = await askConfirm({
      title: 'Reset task to pilot pending',
      message:
        'Reset this task to pilot pending? Pilot cancel, partial reason, spray submission, and waypoint data will be cleared so the pilot can enter again.',
      confirmLabel: 'Reset task',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    setCancelSubmitting(true);
    try {
      await resetPilotCancel({ taskId: task.task_id }).unwrap();
      toast.success('Pilot task reset to pending');
      if (selectedMission) {
        fetchCancelStatus(selectedMission.id);
      }
      if (fieldId && selectedMission) {
        const taskResult = await fetchTasksByPlanAndField(
          { planId: selectedMission.id, fieldId },
          false
        );
        if (taskResult.data) {
          const previousTasks = fieldTasks[fieldId]?.tasks || [];
          setFieldTasks((prev) => ({
            ...prev,
            [fieldId]: mapTasksResponse(taskResult.data, fieldId, selectedMission.id, previousTasks),
          }));
        }
      }
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to reset pilot task');
    } finally {
      setCancelSubmitting(false);
    }
  };

  // Helper to get cancel reason text by id
  const getCancelReasonText = (reasonId) => {
    if (!reasonId || reasonId === 0 || reasonId === '0') return null;
    const r = cancelReasons.find((cr) => cr.id === Number(reasonId));
    return r ? r.reason : null;
  };

  const handleCancelTaskSubmit = async () => {
    const reasonNum = Number(selectedCancelReason);
    if (!cancelTaskId || !Number.isFinite(reasonNum) || reasonNum <= 0) {
      toast.error('Please select a cancellation reason');
      return;
    }
    setCancelSubmitting(true);
    try {
      const isEdit = isOpsCancelEditMode();
      const res = await cancelTask({ taskId: cancelTaskId, reasonId: reasonNum }).unwrap();
      toast.success(res?.message || (isEdit ? 'Cancel reason updated successfully' : 'Task cancelled successfully'));
      setShowCancelPopup(false);
      await refreshAfterCancelChange();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to cancel task');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleContainerClick = (missionId) => {
    setSelectedMissionId(missionId); // Update selected mission ID
    handleMissionClick(missionId); // Call original handler
  };

  // Image modal handlers
  const openImage = (imageSrc) => {
    setSelectedImage(imageSrc || '/assets/images/no-plan-found.png');
    setRotation(0);
  };

  const closeImage = () => {
    setSelectedImage(null);
    setRotation(0);
  };

  const rotateLeft = (e) => {
    e.stopPropagation();
    setRotation((prev) => (prev - 90) % 360);
  };

  const rotateRight = (e) => {
    e.stopPropagation();
    setRotation((prev) => (prev + 90) % 360);
  };

  const downloadImage = (e) => {
    e.stopPropagation();
    const link = document.createElement('a');
    link.href = selectedImage;
    link.download = `field_image_${new Date().getTime()}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStatusBackground = (status) => {
    switch (status) {
      case 'Pending': return '#E4E4E4FF';
      case 'Complete': return '#DAFFDBFF';
      case 'Cancel': return '#FFDEDEFF';
      default: return '#0080C0FF';
    }
  };

  const handleMonthChange = async (date) => {
    if (!date) return;
    const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
    setSelectedMonth(monthStart);
    setFilterDate(null);
    await loadPlans({ monthDate: monthStart, dayDate: null, status: statusFilter });
  };

  const handleFilterDateChange = async (date) => {
    setFilterDate(date || null);
    await loadPlans({
      monthDate: selectedMonth,
      dayDate: date || null,
      status: statusFilter,
    });
  };

  const handleStatusFilterChange = async (nextStatus) => {
    setStatusFilter(nextStatus);
    await loadPlans({
      monthDate: selectedMonth,
      dayDate: filterDate,
      status: nextStatus,
    });
  };

  /** Refresh list after Dir-Ops / DJI updates (keeps current month/date/status filters). */
  const handleDateChange = async () => {
    await loadPlans({
      monthDate: selectedMonth,
      dayDate: filterDate,
      status: statusFilter,
    });
  };

  const dayClassName = (date) => {
    if (
      date.getMonth() !== selectedMonth.getMonth() ||
      date.getFullYear() !== selectedMonth.getFullYear()
    ) {
      return undefined;
    }
    const key = formatDayKey(date);
    const color = dateColorMap[key];
    if (color === 'orange') return 'dep-day--pending';
    if (color === 'green') return 'dep-day--done';
    return undefined;
  };

  const handleMissionClick = async (missionId) => {
    setLoadingMissionDetails(true);
    try {
      // Clear all field-related state when switching missions to prevent stale data
      setFieldTasks({});
      setLoadingFields({});
      setExpandedDivisions([]);
      setExpandedFields([]);
      setTaskCancelStatusMap({});

      const summaryResult = await fetchPlanSummary(missionId);
      const response = summaryResult.data;
      if (response) {
        const mission = { ...response, id: missionId };
        setSelectedMission(mission);
        fetchCancelStatus(missionId);

        // Load every field's tasks immediately so the viewer can show all task cards
        const fields = (mission.divisions || []).flatMap((d) => d.checkedFields || []);
        if (fields.length > 0) {
          const results = await Promise.all(
            fields.map(async (field) => {
              try {
                const taskResult = await fetchTasksByPlanAndField(
                  { planId: missionId, fieldId: field.field_id },
                  false
                );
                const tasks = (taskResult.data?.tasks || []).map((task) => ({
                  ...task,
                  task_image: task.task_image ? `${task.task_image}?${Date.now()}` : null,
                  dji_image: task.dji_image ? `${task.dji_image}?${Date.now()}` : null,
                  expanded: true,
                  _field: field,
                  _divisionId: null,
                }));
                return { fieldId: field.field_id, tasks, field };
              } catch (err) {
                console.error(`Error fetching tasks for field ${field.field_id}:`, err);
                return { fieldId: field.field_id, tasks: [], field };
              }
            })
          );

          const nextFieldTasks = {};
          results.forEach(({ fieldId, tasks }) => {
            nextFieldTasks[fieldId] = {
              tasks,
              field_id: fieldId,
              mission_id: missionId,
            };
          });
          setFieldTasks(nextFieldTasks);
        }
      } else {
        setSelectedMission(null);
      }
    } catch (error) {
      console.error('Error fetching mission details:', error);
    } finally {
      setLoadingMissionDetails(false);
    }
  };

  const toggleTaskExpansion = (fieldId, taskIndex) => {
    setFieldTasks((prev) => {
      if (!prev[fieldId] || !prev[fieldId].tasks) return prev;
      return {
        ...prev,
        [fieldId]: {
          ...prev[fieldId],
          tasks: prev[fieldId].tasks.map((task, idx) =>
            idx === taskIndex ? { ...task, expanded: !task.expanded } : task
          ),
        },
      };
    });
  };

  const toggleDivision = (divisionId) => {
    setExpandedDivisions((prev) =>
      prev.includes(divisionId)
        ? prev.filter((id) => id !== divisionId)
        : [...prev, divisionId]
    );
  };

  const handleFieldClick = async (fieldId) => {
    if (!selectedMission || !selectedMission.id) {
      console.warn('No mission selected');
      return;
    }

    setExpandedFields((prev) =>
      prev.includes(fieldId)
        ? prev.filter((id) => id !== fieldId)
        : [...prev, fieldId]
    );

    // Always fetch fresh data when clicking a field to ensure we have correct data for current mission
    // This prevents showing stale data from previous missions with same field IDs
    const existingFieldData = fieldTasks[fieldId];
    const shouldFetch = !existingFieldData || existingFieldData.mission_id !== selectedMission.id;

    if (shouldFetch) {
      setLoadingFields((prev) => ({ ...prev, [fieldId]: true }));
      try {
        const taskResult = await fetchTasksByPlanAndField(
          { planId: selectedMission.id, fieldId },
          false
        );
        const response = taskResult.data || {};
        if (response.tasks && response.tasks.length > 0) {
          setFieldTasks((prev) => ({
            ...prev,
            [fieldId]: {
              tasks: response.tasks.map((task) => ({
                ...task,
                task_image: task.task_image ? `${task.task_image}?${Date.now()}` : null,
                dji_image: task.dji_image ? `${task.dji_image}?${Date.now()}` : null,
              })),
              field_id: fieldId,
              mission_id: selectedMission.id, // Store mission ID to verify data belongs to current mission
            },
          }));
        } else {
          setFieldTasks((prev) => ({
            ...prev,
            [fieldId]: {
              tasks: [],
              field_id: fieldId,
              mission_id: selectedMission.id, // Store mission ID even for empty tasks
            },
          }));
        }
      } catch (error) {
        console.error('Error fetching field tasks:', error);
      } finally {
        setLoadingFields((prev) => ({ ...prev, [fieldId]: false }));
      }
    }
  };

  const calculateTotalExtent = () => {
    if (!selectedMission?.divisions) {
      console.warn('No divisions found in mission, returning 0');
      return 0;
    }
    const total = selectedMission.divisions.reduce((total, division) => {
      const divisionTotal = division.checkedFields.reduce((sum, field) => {
        const fieldArea = parseFloat(field.field_area) || 0;
        return sum + fieldArea;
      }, 0);
      return total + divisionTotal;
    }, 0);
    return total.toFixed(2);
  };

  useEffect(() => {
    void loadPlans({
      monthDate: selectedMonth,
      dayDate: null,
      status: 'pending',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTaskApproveClick = async (fieldId, taskData) => {
    setTaskLoading(taskData.task_id); // Set loading for this specific task
    try {
      // Find the correct field from the mission data
      let fieldInfo = null;
      if (selectedMission && selectedMission.divisions) {
        for (const division of selectedMission.divisions) {
          const field = division.checkedFields?.find(f => f.field_id === fieldId);
          if (field) {
            fieldInfo = field;
            break;
          }
        }
      }

      const taskResult = await fetchTasksByPlanAndField(
        { planId: selectedMission.id, fieldId },
        false
      );
      const freshData = taskResult.data || {};
      const freshTask = freshData.tasks?.find((t) => t.task_id === taskData.task_id) || taskData;
      setCurrentTask({ ...freshTask, field_id: fieldId });
      setCurrentField(fieldInfo);
      setDjiData({
        dji_field_area: freshTask.dji_field_area || '',
        dji_spraying_area: freshTask.dji_spraying_area || '',
      });
      setDjiMapFile(null);
      setUsePilotImageAsMap(false);
      setPilotDataApplied(false);

      // Fetch existing report data to show button color immediately
      try {
        const reportResult = await fetchTaskFlag(freshTask.task_id);
        const reportRes = reportResult.data;
        if (reportRes && reportRes.flags && reportRes.flags.length > 0) {
          const flag = reportRes.flags[0];
          setExistingReportData(flag);
        } else {
          setExistingReportData(null);
        }
      } catch (reportError) {
        console.error('Error fetching report data:', reportError);
        setExistingReportData(null);
      }

      setShowTaskPopup(true);
    } catch (error) {
      console.error('Error refreshing task data:', error);
      toast.error('Failed to load latest task data');
    } finally {
      setTaskLoading(null); // Clear loading state
    }
  };

  const handleTaskPopupClose = () => {
    setShowTaskPopup(false);
    setCurrentField(null);
    setCurrentTask(null);
    setDjiData(EMPTY_DJI_DATA);
    setDjiMapFile(null);
    setUsePilotImageAsMap(false);
    setPilotDataApplied(false);
    // Reset existing report data when closing the task popup
    setExistingReportData(null);
  };

  const pilotTaskImageUrl = String(currentTask?.task_image || '').trim();
  const pilotDataAvailable =
    Boolean(pilotTaskImageUrl) ||
    PILOT_TO_DJI_FIELDS.some(([pilotKey]) => hasRequiredPositiveNumber(currentTask?.[pilotKey]));
  /** Copies pilot values and task image into the DJI side in the popup only; nothing is saved until Upload. */
  const handleApplyPilotData = () => {
    if (!currentTask) return;
    const applied = {};
    PILOT_TO_DJI_FIELDS.forEach(([pilotKey, djiKey]) => {
      if (hasRequiredPositiveNumber(currentTask[pilotKey])) {
        applied[djiKey] = String(Number(currentTask[pilotKey]));
      }
    });
    if (Object.keys(applied).length === 0 && !pilotTaskImageUrl) {
      toast.warning('No pilot data to apply for this task.');
      return;
    }
    setDjiData((prev) => ({ ...prev, ...applied }));
    if (pilotTaskImageUrl) {
      setDjiMapFile(null);
      setUsePilotImageAsMap(true);
    }
    setPilotDataApplied(true);
  };

  const clearPendingDjiMap = () => {
    setDjiMapFile(null);
    setUsePilotImageAsMap(false);
  };

  const handleDjiMapFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(jpe?g|jfif|png|gif|webp)$/i.test(file.name)) {
      toast.error('Map image must be a JPG, PNG, GIF or WEBP file.');
      return;
    }
    if (file.size > DJI_MAP_MAX_BYTES) {
      toast.error('Map image must be 50 MB or smaller.');
      return;
    }
    setUsePilotImageAsMap(false);
    setDjiMapFile(file);
  };

  const StatusToggle = ({ status, onChange }) => {
    const getPosition = () => {
      if (status === 'a') return 'right';
      if (status === 'r') return 'left';
      return 'center';
    };

    const handleClick = (newStatus) => {
      onChange(newStatus);
    };

    return (
      <div className="tri-state-toggle">
        <div className={`slider ${getPosition()}`} />
        <div className="toggle-options">
          <div
            className={`option left ${status === 'r' ? 'active' : ''}`}
            onClick={() => handleClick('r')}
          >
            <FaTimes className="icon" />
          </div>
          <div className="option center">
            <FaMinus className="icon" />
          </div>
          <div
            className={`option right ${status === 'a' ? 'active' : ''}`}
            onClick={() => handleClick('a')}
          >
            <FaCheck className="icon" />
          </div>
        </div>
      </div>
    );
  };

  const getSavedDjiImageUrl = () => {
    if (currentTask?.dji_image) {
      return currentTask.dji_image;
    }
    if (currentTask?.image_crop) {
      return getResourceUrl('DJI_SCREEN_IMAGE', currentTask.image_crop);
    }
    return null;
  };

  /** Map shown in the popup: newly chosen file, pilot task image (after Apply), or the saved DJI map. */
  const djiMapDisplayUrl =
    djiMapPreview || (usePilotImageAsMap ? pilotTaskImageUrl : '') || getSavedDjiImageUrl();
  const hasPendingDjiMap = Boolean(djiMapFile) || usePilotImageAsMap;

  const handleSubmit = async () => {
    const parseArea = (value) => {
      const n = Number(String(value ?? '').replace(/,/g, ''));
      return Number.isFinite(n) ? n : 0;
    };
    const fullFieldArea = parseArea(currentField?.field_area || currentTask?.task_fieldArea || 0);
    const enteredDjiFieldArea = parseArea(djiData?.dji_field_area);
    const isBelowPartialThreshold =
      fullFieldArea > 0 && enteredDjiFieldArea < fullFieldArea * PARTIAL_DJI_AREA_RATIO;

    const hasSubmittedCancelReason = () => {
      const cancelInfo = taskCancelStatusMap[currentTask?.task_id];
      if (!cancelInfo) return false;
      return Number(cancelInfo.ops_cancel_id || 0) > 0 || Boolean(String(cancelInfo.ops_cancel_reason || '').trim());
    };

    const pilotFieldAreaValue = Number(currentTask?.task_fieldArea || currentField?.field_area || 0);
    const hasPilotFieldArea = Number.isFinite(pilotFieldAreaValue) && pilotFieldAreaValue > 0;
    const hasTaskImage = Boolean(String(currentTask?.task_image || '').trim());
    if (!hasPilotFieldArea || !hasTaskImage) {
      toast.warning('Pilot Field Area (Ha) and Task Image are required before submitting DJI data.');
      return;
    }
    if (!hasRequiredPositiveNumber(djiData.dji_field_area)) {
      toast.warning('DJI Field Area is required.');
      return;
    }
    if (!hasPendingDjiMap && !getSavedDjiImageUrl()) {
      toast.warning('Please choose the DJI map image before uploading.');
      return;
    }

    if (isBelowPartialThreshold && !hasSubmittedCancelReason()) {
      setCancelPopupMode('partial');
      setCancelReasonFlagFilter('');
      loadCancelReasonsForPopup('partial');
      setCancelTaskId(currentTask.task_id);
      setCancelFieldId(currentTask.field_id);
      const existingOps = Number(taskCancelStatusMap[currentTask.task_id]?.ops_cancel_id || 0);
      if (existingOps > 0) {
        setSelectedCancelReason(existingOps);
      } else {
        const pilotSuggested = getPilotSuggestedReason(currentTask.task_id);
        setSelectedCancelReason(pilotSuggested?.id || null);
      }
      setShowCancelPopup(true);
      toast.info('DJI field area is below 70%. Please save a partial (h) reason before submitting DJI data.');
      return;
    }

    setIsSubmitting(true);
    try {
      const formatNumber = (value, decimals = 2) => {
        const num = Number(String(value).replace(/,/g, ''));
        return Number.isNaN(num) ? 0 : num.toFixed(decimals);
      };

      const response = await submitDjiRecord({
        taskId: currentTask.task_id,
        djiImage: djiMapFile,
        usePilotImage: !djiMapFile && usePilotImageAsMap ? 1 : undefined,
        dji_field_area: formatNumber(djiData.dji_field_area),
        dji_spraying_area: formatNumber(djiData.dji_spraying_area),
        dji_spraying_litres: formatNumber(calcDjiSprayedLitres(djiData.dji_field_area)),
      }).unwrap();

      if (response?.success || response?.status === 'true') {
        toast.success('DJI map and data uploaded successfully!');
        try {
          // Keep the open plan on the right; only refresh this field + left-list progress.
          if (selectedMission?.id && currentTask?.field_id) {
            const updatedResult = await fetchTasksByPlanAndField(
              { planId: selectedMission.id, fieldId: currentTask.field_id },
              false
            );
            const previousTasks = fieldTasks[currentTask.field_id]?.tasks || [];
            setFieldTasks((prev) => ({
              ...prev,
              [currentTask.field_id]: mapTasksResponse(
                updatedResult.data,
                currentTask.field_id,
                selectedMission.id,
                previousTasks
              ),
            }));
            await fetchCancelStatus(selectedMission.id);
          }

          const refreshedPlans = await refreshDayProgressStats();
          const updatedPlan = (refreshedPlans || []).find(
            (p) => Number(p.id) === Number(selectedMission?.id)
          );
          if (updatedPlan?.completionStats && selectedMission?.id) {
            setSelectedMission((prev) =>
              prev && Number(prev.id) === Number(selectedMission.id)
                ? {
                    ...prev,
                    completed: updatedPlan.completed ?? prev.completed,
                    completionStats: {
                      totalFields: Number(updatedPlan.completionStats.totalFields) || 0,
                      completedFields: Number(updatedPlan.completionStats.completedFields) || 0,
                      pendingFields: Number(updatedPlan.completionStats.pendingFields) || 0,
                      resolvedFields: Number(updatedPlan.completionStats.resolvedFields) || 0,
                      resolvedPercentage: Number(updatedPlan.completionStats.resolvedPercentage) || 0,
                      canceledFields: Number(updatedPlan.completionStats.canceledFields) || 0,
                      completionPercentage: Number(updatedPlan.completionStats.completionPercentage) || 0,
                      cancelPercentage: Number(updatedPlan.completionStats.cancelPercentage) || 0,
                    },
                  }
                : prev
            );
          }
        } catch (error) {
          console.error('Error refreshing after DJI submit:', error);
        }
        handleTaskPopupClose();
      } else {
        toast.error('Submission failed. Please try again.');
      }
    } catch (error) {
      toast.error(error?.data?.message || 'An error occurred during upload.');
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };


  const taskPopupPartialInfo = useMemo(() => {
    if (!showTaskPopup || !currentTask) return null;
    const pilotArea = Number(currentField?.field_area || currentTask.task_fieldArea || 0);
    const djiArea = Number(String(djiData?.dji_field_area ?? '').replace(/,/g, '')) || 0;
    if (pilotArea <= 0) return null;
    const pct = Math.round((djiArea / pilotArea) * 100);
    const belowThreshold = djiArea < pilotArea * PARTIAL_DJI_AREA_RATIO;
    return { pilotArea, djiArea, pct, belowThreshold };
  }, [showTaskPopup, currentTask, currentField, djiData?.dji_field_area]);

  useEffect(() => {
    if (showReportPopup && currentTask) {
      setReportLoading(true);
      setReportReasons([]);
      setSelectedReportReasons([]);
      setReportDescription('');
      setExistingReportData(null);

      const loadReportData = async () => {
        try {
          const [reasonsResult, reportResult] = await Promise.all([
            fetchFlagReasons(),
            fetchTaskFlag(currentTask.task_id),
          ]);

          const reasonsRes = reasonsResult.data;
          const reportRes = reportResult.data;

          if (Array.isArray(reasonsRes)) {
            setReportReasons(reasonsRes);
            console.log('Fetched report reasons:', reasonsRes);
          }
          if (reportRes && reportRes.flags && reportRes.flags.length > 0) {
            const flag = reportRes.flags[0];
            setExistingReportData(flag);
            setReportDescription(flag.reason_text || '');
            setSelectedReportReasons(
              (flag.reasons || []).map((r) => String(r.reason_id))
            );
          }
        } catch (error) {
          console.error('Error fetching report data:', error);
        } finally {
          setReportLoading(false);
        }
      };

      loadReportData();
    } else if (!showReportPopup) {
      setReportReasons([]);
      setSelectedReportReasons([]);
      setReportDescription('');
      // Only reset existingReportData if task popup is also closed
      if (!showTaskPopup) {
        setExistingReportData(null);
      }
      setReportLoading(false);
      setReportSubmitting(false);
    }
    // eslint-disable-next-line
  }, [showReportPopup, currentTask, showTaskPopup]);

  // ── helpers ──────────────────────────────────────────────────
  const getPlanRowClass = (mission) => {
    if (mission.activated === 0) return 'dep-plan-row--cancelled';
    if (mission.team_assigned === 0) return 'dep-plan-row--noteam';
    if (mission.completed === 1) return 'dep-plan-row--completed';
    return 'dep-plan-row--pending';
  };
  const getPlanStatusDotClass = (mission) => {
    if (mission.activated === 0) return 'dep-plan-row-status--cancelled';
    if (mission.team_assigned === 0) return 'dep-plan-row-status--noteam';
    if (mission.completed === 1) return 'dep-plan-row-status--completed';
    return 'dep-plan-row-status--pending';
  };
  const getTaskChipClass = (statusText) => {
    if (!statusText) return 'dep-task-chip--default';
    const s = statusText.toLowerCase();
    if (s === 'complete' || s === 'completed') return 'dep-task-chip--complete';
    if (s === 'cancel' || s === 'cancelled') return 'dep-task-chip--cancel';
    if (s === 'pending') return 'dep-task-chip--pending';
    return 'dep-task-chip--default';
  };

  const sortedMissions = useMemo(() => [...missions].sort((a, b) => {
    // Earliest plan date first within the month
    const dateA = String(a.picked_date || '').slice(0, 10);
    const dateB = String(b.picked_date || '').slice(0, 10);
    if (dateA && dateB && dateA !== dateB) return dateA.localeCompare(dateB);
    if (dateA && !dateB) return -1;
    if (!dateA && dateB) return 1;

    if (a.activated === 0 && b.activated !== 0) return 1;
    if (a.activated !== 0 && b.activated === 0) return -1;
    if (a.team_assigned !== 0 && b.team_assigned === 0) return -1;
    if (a.team_assigned === 0 && b.team_assigned !== 0) return 1;
    if (a.total_sub_task_ops_room_pending_subs !== 0 && b.total_sub_task_ops_room_pending_subs === 0) return -1;
    if (a.total_sub_task_ops_room_pending_subs === 0 && b.total_sub_task_ops_room_pending_subs !== 0) return 1;
    if (a.total_sub_task_ops_room_rejected_subs !== 0 && b.total_sub_task_ops_room_rejected_subs === 0) return -1;
    if (a.total_sub_task_ops_room_rejected_subs === 0 && b.total_sub_task_ops_room_rejected_subs !== 0) return 1;
    return a.id - b.id;
  }), [missions]);

  const isActionablePending = (m) =>
    Number(m.activated) !== 0 && Number(m.team_assigned) !== 0 && Number(m.completed) !== 1;
  const pendingCount = missions.filter(isActionablePending).length;
  const doneCount = missions.filter((m) => Number(m.completed) === 1).length;
  const noTeamCount = missions.filter(
    (m) => Number(m.team_assigned) === 0 && Number(m.activated) !== 0 && Number(m.completed) !== 1
  ).length;
  const deactivatedCount = missions.filter((m) => Number(m.activated) === 0).length;

  const dayFieldTotals = useMemo(() => {
    return missions.reduce(
      (acc, m) => {
        // Team-not-assigned plans are viewable via filter but excluded from progress.
        if (Number(m.team_assigned) === 0) return acc;
        if (Number(m.activated) === 0) return acc;
        const stats = m.completionStats || {};
        acc.totalFields += Number(stats.totalFields) || 0;
        acc.completedFields += Number(stats.completedFields) || 0;
        acc.canceledFields += Number(stats.canceledFields) || 0;
        acc.resolvedFields +=
          Number(stats.resolvedFields) ||
          Math.min(
            Number(stats.totalFields) || 0,
            (Number(stats.completedFields) || 0) + (Number(stats.canceledFields) || 0)
          );
        return acc;
      },
      { totalFields: 0, completedFields: 0, canceledFields: 0, resolvedFields: 0 }
    );
  }, [missions]);

  const dayOpsPct =
    dayFieldTotals.totalFields > 0
      ? Math.round((dayFieldTotals.completedFields / dayFieldTotals.totalFields) * 100)
      : 0;
  const dayResolvedPct =
    dayFieldTotals.totalFields > 0
      ? Math.round((dayFieldTotals.resolvedFields / dayFieldTotals.totalFields) * 100)
      : 0;

  return (
    <div className="dayendprocess">

      {/* ══ HEADER TOOLBAR ══════════════════════════════════════════ */}
      <div className="dep-hdr">
        <div className="dep-hdr-left">
          <button
            type="button"
            className="dep-hdr-back"
            onClick={() => navigate({ pathname: '/home/workflowDashboard', search: routerLocation.search })}
            title="Back to Workflow Dashboard"
            aria-label="Back to Workflow Dashboard"
          >
            ←
          </button>
          <div className="dep-hdr-title-block">
            <h1 className="dep-hdr-title">Day End Process</h1>
            {missions.length > 0 && (
              <div className="dep-hdr-badge" aria-live="polite">
                {statusFilter === 'pending' ? (
                  <span className="dep-hdr-badge-pill dep-hdr-badge-pill--pending">
                    {pendingCount} Pending
                  </span>
                ) : statusFilter === 'noteam' ? (
                  <span className="dep-hdr-badge-pill dep-hdr-badge-pill--pending">
                    {noTeamCount} No team
                  </span>
                ) : statusFilter === 'completed' ? (
                  <span className="dep-hdr-badge-pill dep-hdr-badge-pill--done">
                    {doneCount} Done
                  </span>
                ) : statusFilter === 'deactivated' ? (
                  <span className="dep-hdr-badge-pill dep-hdr-badge-pill--total">
                    {deactivatedCount} Deactivated
                  </span>
                ) : (
                  <>
                    <span className="dep-hdr-badge-pill dep-hdr-badge-pill--total">
                      {missions.length} Plans
                    </span>
                    {pendingCount > 0 && (
                      <span className="dep-hdr-badge-pill dep-hdr-badge-pill--pending">
                        {pendingCount} Pending
                      </span>
                    )}
                    {noTeamCount > 0 && (
                      <span className="dep-hdr-badge-pill dep-hdr-badge-pill--pending">
                        {noTeamCount} No team
                      </span>
                    )}
                    {doneCount > 0 && (
                      <span className="dep-hdr-badge-pill dep-hdr-badge-pill--done">
                        {doneCount} Done
                      </span>
                    )}
                    {deactivatedCount > 0 && (
                      <span className="dep-hdr-badge-pill dep-hdr-badge-pill--total">
                        {deactivatedCount} Off
                      </span>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="dep-hdr-filters" role="group" aria-label="Day end filters">
          <DatePicker
            selected={selectedMonth}
            onChange={handleMonthChange}
            dateFormat="MMM yyyy"
            showMonthYearPicker
            customInput={<CustomDateInput prefix="Month" />}
          />
          <DatePicker
            selected={filterDate}
            onChange={handleFilterDateChange}
            dateFormat="yyyy/MM/dd"
            placeholderText="All month"
            minDate={new Date(selectedMonth.getFullYear(), selectedMonth.getMonth(), 1)}
            maxDate={new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 0)}
            dayClassName={dayClassName}
            customInput={
              <CustomDateInput
                prefix="Date"
                onClear={() => void handleFilterDateChange(null)}
              />
            }
          />
          <div className="dep-hdr-control dep-hdr-control--select">
            <span className="dep-hdr-control-prefix">Status</span>
            <select
              className="dep-hdr-control-value dep-hdr-status"
              value={statusFilter}
              onChange={(e) => void handleStatusFilterChange(e.target.value)}
              aria-label="Status filter"
            >
              <option value="pending">Pending</option>
              <option value="noteam">No team</option>
              <option value="completed">Completed</option>
              <option value="deactivated">Deactivated</option>
              <option value="all">All</option>
            </select>
          </div>
        </div>
      </div>

      {/* Combined OPS complete + canceled progress */}
      {missions.length > 0 && dayFieldTotals.totalFields > 0 && (
        <div className="dep-day-progress">
          <div className="dep-day-progress-item">
            <div className="dep-day-progress-row">
              <span className="dep-day-progress-label">Progress (complete + canceled)</span>
              <span className="dep-day-progress-pct">
                {dayResolvedPct}% ({dayFieldTotals.resolvedFields}/{dayFieldTotals.totalFields})
                <span className="dep-day-progress-split">
                  {' '}
                  · OPS {dayFieldTotals.completedFields} · Cancel {dayFieldTotals.canceledFields}
                </span>
              </span>
            </div>
            <div className="dep-day-progress-bg dep-day-progress-bg--stacked">
              <div
                className={`dep-day-progress-fill dep-day-progress-fill--ops${dayResolvedPct >= 100 ? ' is-done' : ''}`}
                style={{ width: `${Math.min(dayOpsPct, 100)}%` }}
              />
              <div
                className={`dep-day-progress-fill dep-day-progress-fill--cancel${dayResolvedPct >= 100 ? ' is-full' : ''}`}
                style={{
                  left: `${Math.min(dayOpsPct, 100)}%`,
                  width: `${Math.min(Math.max(dayResolvedPct - dayOpsPct, 0), 100 - Math.min(dayOpsPct, 100))}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ══ MAIN BODY ════════════════════════════════════════════════ */}
      <div className="dep-body">

        {/* ── LEFT: PLAN SELECTOR ─────────────────────────────────── */}
        <div className="dep-plans">
          <div className="dep-plans-hdr">
            <span className="dep-plans-hdr-label">Plans</span>
            {missions.length > 0 && (
              <span className="dep-plans-hdr-count">{missions.length}</span>
            )}
          </div>

          <div className="dep-plans-list">
            {loadingMissions ? (
              <div className="dep-plans-loading">
                <Bars height="36" width="36" color="#2563eb" ariaLabel="loading" />
              </div>
            ) : sortedMissions.length === 0 ? (
              <div className="dep-plans-empty">
                <div className="dep-plans-empty-icon">📋</div>
                <div className="dep-plans-empty-title">No plans found</div>
                <div className="dep-plans-empty-hint">
                  {filterDate
                    ? `No ${statusFilter} plans for ${formatDayKey(filterDate)}.`
                    : `No ${statusFilter} plans for ${formatMonthKey(selectedMonth)}.`}{' '}
                  Try another month, date, or status filter.
                </div>
              </div>
            ) : (
              sortedMissions.map((mission) => {
                const isSelected = selectedMissionId === mission.id;
                const isDeactivated = mission.activated === 0;
                const isNoTeam = mission.team_assigned === 0;
                const disableToggle = !showDirOpsApprovalFeature || isDeactivated || isNoTeam;
                const resolvedPct =
                  mission.completionStats?.resolvedPercentage ??
                  Math.min(
                    100,
                    (mission.completionStats?.completionPercentage || 0) +
                      (mission.completionStats?.cancelPercentage || 0)
                  );
                const canceledFields = Number(mission.completionStats?.canceledFields) || 0;
                const resolvedFields =
                  Number(mission.completionStats?.resolvedFields) ||
                  Math.min(
                    Number(mission.completionStats?.totalFields) || 0,
                    (Number(mission.completionStats?.completedFields) || 0) + canceledFields
                  );
                const opsShare =
                  mission.completionStats?.totalFields > 0
                    ? Math.round(
                        ((Number(mission.completionStats?.completedFields) || 0) /
                          mission.completionStats.totalFields) *
                          100
                      )
                    : 0;

                return (
                  <div
                    key={mission.id}
                    className={`dep-plan-card ${getPlanRowClass(mission)} ${isSelected ? 'dep-plan-row--selected' : ''}`}
                  >
                    <div
                      className="dep-plan-row"
                      title={`${mission.group} — Plan #${mission.id}`}
                      onClick={() => handleContainerClick(mission.id)}
                    >
                      <div className="dep-plan-row-info">
                        <div className="dep-plan-row-name">
                          <span className="dep-plan-row-estate">{mission.group}</span>
                          <span className="dep-plan-row-id">#{mission.id}</span>
                        </div>
                        <div className="dep-plan-row-meta">
                          {mission.picked_date ? (
                            <span className="dep-plan-row-date">{mission.picked_date}</span>
                          ) : null}
                          <span className="dep-plan-row-op">
                            {mission.operator_name?.trim() || 'No operator'}
                          </span>
                        </div>
                        {(isDeactivated || isNoTeam) && (
                          <div className="dep-plan-alerts">
                            {isDeactivated && (
                              <span className="dep-plan-alert dep-plan-alert--deactivated">
                                Deactivated plan
                              </span>
                            )}
                            {isNoTeam && !isDeactivated && (
                              <span className="dep-plan-alert dep-plan-alert--noteam">
                                Team not assigned
                              </span>
                            )}
                            {isNoTeam && isDeactivated && (
                              <span className="dep-plan-alert dep-plan-alert--noteam">
                                Team not assigned
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      {isDeactivated ? (
                        <span className="dep-plan-state-tag dep-plan-state-tag--off">OFF</span>
                      ) : isNoTeam ? (
                        <span className="dep-plan-state-tag dep-plan-state-tag--noteam">NO TEAM</span>
                      ) : (
                        <span className={`dep-plan-row-status ${getPlanStatusDotClass(mission)}`} />
                      )}
                    </div>

                    {mission.completionStats?.totalFields > 0 && (
                      <div className="dep-plan-meters" onClick={() => handleContainerClick(mission.id)}>
                        <div className="dep-plan-ops">
                          <div className="dep-plan-ops-row">
                            <span className="dep-plan-ops-label">Progress</span>
                            <span className="dep-plan-ops-pct">
                              {resolvedPct}% ({resolvedFields}/{mission.completionStats.totalFields})
                              <span className="dep-day-progress-split">
                                {' '}
                                · OPS {mission.completionStats.completedFields} · Cancel {canceledFields}
                              </span>
                            </span>
                          </div>
                          <div className="dep-plan-ops-bg dep-plan-ops-bg--stacked">
                            <div
                              className={`dep-plan-ops-fill ${resolvedPct >= 100 ? 'dep-plan-ops-fill--done' : ''}`}
                              style={{ width: `${Math.min(opsShare, 100)}%` }}
                            />
                            <div
                              className={`dep-plan-ops-fill dep-plan-ops-fill--cancel${resolvedPct >= 100 ? ' is-full' : ''}`}
                              style={{
                                left: `${Math.min(opsShare, 100)}%`,
                                width: `${Math.min(
                                  Math.max(resolvedPct - opsShare, 0),
                                  100 - Math.min(opsShare, 100)
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {showDirOpsApprovalFeature && (
                      <div className="dep-plan-dirops" onClick={(e) => e.stopPropagation()}>
                        <div className="dep-plan-dirops-col">
                          <span className="dep-plan-dirops-label">
                            Completed
                            {disableToggle && (
                              <span className="dep-plan-dirops-blocked">
                                {isDeactivated ? ' — blocked' : ' — no team'}
                              </span>
                            )}
                          </span>
                          <label
                            className="dep-sw"
                            title={
                              isDeactivated
                                ? 'Cannot mark completed: plan is deactivated'
                                : isNoTeam
                                  ? 'Cannot mark completed: team not assigned'
                                  : ''
                            }
                          >
                            <input
                              type="checkbox"
                              checked={mission.completed === 1}
                              disabled={disableToggle}
                              onChange={async (e) => {
                                if (!showDirOpsApprovalFeature) {
                                  toast.error("You don't have permission to mark plans completed");
                                  return;
                                }
                                const newStatus = e.target.checked ? 1 : 0;
                                try {
                                  setMissions(missions.map((m) =>
                                    m.id === mission.id
                                      ? { ...m, completed: newStatus, ops_email_sent_at: null }
                                      : m
                                  ));
                                  const response = await updateOpsApproval({
                                    planId: mission.id,
                                    status: newStatus,
                                  }).unwrap();
                                  if (response.status === 'true' || response.success === true) {
                                    toast.success('Status updated successfully');
                                    await handleDateChange();
                                  } else {
                                    setMissions(missions);
                                    toast.error(response.message || 'Update failed');
                                  }
                                } catch (error) {
                                  console.error('Update error:', error);
                                  setMissions(missions);
                                  toast.error('Failed to update status');
                                }
                              }}
                            />
                            <span className="dep-sw-track">
                              <span className="dep-sw-thumb" />
                            </span>
                          </label>
                        </div>

                        {(() => {
                          const emailAt = mission.ops_email_sent_at;
                          const emailStatus = String(mission.ops_email_status || '').toLowerCase();
                          const isDone = Number(mission.completed) === 1;
                          const alreadySent = emailStatus === 'sent' || (Boolean(emailAt) && emailStatus !== 'skipped' && emailStatus !== 'failed');
                          let emailText = 'Ops email —';
                          let emailClass = 'dep-plan-email-status dep-plan-email-status--idle';
                          if (isDone && isDeactivated && !alreadySent && emailStatus !== 'skipped') {
                            emailText = 'Ops email off (deactivated)';
                            emailClass = 'dep-plan-email-status dep-plan-email-status--idle';
                          } else if (isDone && emailStatus === 'skipped') {
                            emailText = 'No Ops contacts';
                            emailClass = 'dep-plan-email-status dep-plan-email-status--idle';
                          } else if (isDone && emailStatus === 'failed') {
                            emailText = 'Ops email failed';
                            emailClass = 'dep-plan-email-status dep-plan-email-status--pending';
                          } else if (isDone && alreadySent) {
                            emailText = `Sent ${String(emailAt || '').slice(0, 16)}`;
                            emailClass = 'dep-plan-email-status dep-plan-email-status--sent';
                          } else if (isDone) {
                            emailText = 'Ops email pending';
                            emailClass = 'dep-plan-email-status dep-plan-email-status--pending';
                          }
                          const sending = sendingOpsEmailPlanId === mission.id;
                          const canSend = isDone && !isDeactivated && !sending;
                          return (
                            <div className="dep-plan-dirops-col dep-plan-dirops-col--email">
                              <span className={emailClass} title={emailAt || undefined}>
                                {emailText}
                              </span>
                              {showOpsManualSend ? (
                                <button
                                  type="button"
                                  className="dep-plan-email-send"
                                  disabled={!canSend}
                                  title={
                                    !isDone
                                      ? 'Mark Completed first'
                                      : isDeactivated
                                        ? 'Deactivated plans do not get ops email'
                                        : alreadySent
                                          ? 'Resend ops email with latest plan details'
                                          : 'Send ops email now'
                                  }
                                  onClick={async () => {
                                    if (!isDone) return;
                                    setSendingOpsEmailPlanId(mission.id);
                                    try {
                                      const result = await sendPlanOpsEmailNow({
                                        planId: mission.id,
                                      }).unwrap();
                                      const sentAt =
                                        result?.opsEmailSentAt ||
                                        result?.ops_email_sent_at ||
                                        new Date()
                                          .toLocaleString('sv-SE', { timeZone: 'Asia/Colombo' })
                                          .replace('T', ' ')
                                          .slice(0, 19);
                                      setMissions((prev) =>
                                        prev.map((m) =>
                                          Number(m.id) === Number(mission.id)
                                            ? {
                                                ...m,
                                                ops_email_sent_at: sentAt,
                                                ops_email_status: 'sent',
                                              }
                                            : m
                                        )
                                      );
                                      toast.success(
                                        result?.message ||
                                          (alreadySent ? 'Ops email resent' : 'Ops email sent')
                                      );
                                    } catch (err) {
                                      toast.error(
                                        err?.data?.message ||
                                          err?.message ||
                                          'Failed to send ops email'
                                      );
                                    } finally {
                                      setSendingOpsEmailPlanId(null);
                                    }
                                  }}
                                >
                                  <FaPaperPlane aria-hidden />
                                </button>
                              ) : null}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ── RIGHT: PLAN VIEWER ──────────────────────────────────── */}
        <div className="dep-viewer">

          {/* Loading */}
          {loadingMissionDetails && (
            <div className="dep-viewer-loading">
              <Bars height="44" width="44" color="#2563eb" ariaLabel="loading" />
            </div>
          )}

          {/* Empty state */}
          {!loadingMissionDetails && !selectedMission && (
            <div className="dep-viewer-empty">
              <div className="dep-viewer-empty-icon">🗺</div>
              <div className="dep-viewer-empty-title">Select a plan</div>
              <div className="dep-viewer-empty-hint">
                Click any plan from the left panel to view its fields and tasks here.
              </div>
            </div>
          )}

          {/* Plan viewer */}
          {!loadingMissionDetails && selectedMission && (
            <>
              {/* ── Plan Hero (dark stats bar) ─────────────────────── */}
              <div className="dep-hero">
                <span className="dep-hero-name">
                  {selectedMission?.estateName ?? 'Unknown Estate'}
                </span>
                <div className="dep-hero-stats">
                  <div className="dep-hero-stat">
                    <span className="dep-hero-stat-value">{calculateTotalExtent()} Ha</span>
                    <span className="dep-hero-stat-label">Total Area</span>
                  </div>
                  {selectedMission.completionStats && (
                    <div className="dep-hero-ops">
                      <div className="dep-hero-ops-top">
                        <span className="dep-hero-ops-label">OPS</span>
                        <span className="dep-hero-ops-pct">{selectedMission.completionStats.completionPercentage ?? 0}%</span>
                      </div>
                      <div className="dep-hero-ops-bg">
                        <div
                          className="dep-hero-ops-fill"
                          style={{ width: `${Math.min(selectedMission.completionStats.completionPercentage ?? 0, 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                  <div className="dep-hero-stat">
                    <span className="dep-hero-stat-value">
                      {selectedMission.divisions?.reduce((acc, d) => acc + d.checkedFields.length, 0) ?? 0}
                    </span>
                    <span className="dep-hero-stat-label">Fields</span>
                  </div>
                  <div className="dep-hero-stat">
                    <span className="dep-hero-stat-value">{selectedMission.divisions?.length ?? 0}</span>
                    <span className="dep-hero-stat-label">Divisions</span>
                  </div>
                </div>
              </div>

              {/* ── Division task cards ────────────────────────────── */}
              <div className="dep-tree-wrap">
                {selectedMission.divisions && selectedMission.divisions.length > 0 ? (
                  selectedMission.divisions.map((division) => {
                    const divisionTasks = (division.checkedFields || []).flatMap((field) => {
                      const tasks = fieldTasks[field.field_id]?.tasks || [];
                      return tasks.map((task, taskIndex) => ({
                        task,
                        taskIndex,
                        field,
                      }));
                    });
                    const divisionHa = (division.checkedFields || [])
                      .reduce((s, f) => s + (parseFloat(f.field_area) || 0), 0)
                      .toFixed(2);

                    return (
                      <section key={division.divisionId} className="dep-div-section">
                        <div className="dep-div-banner">
                          <span className="dep-div-name">{division.divisionName}</span>
                          <div className="dep-div-meta">
                            <span className="dep-div-ha">{divisionHa} Ha</span>
                            <span className="dep-task-count-chip">
                              {divisionTasks.length} task{divisionTasks.length !== 1 ? 's' : ''}
                            </span>
                          </div>
                        </div>

                        {divisionTasks.length === 0 ? (
                          <div className="dep-div-empty">No tasks in this division</div>
                        ) : (
                          <div className="dep-task-card-grid">
                            {divisionTasks.map(({ task, field }) => {
                              const cancelInfo = taskCancelStatusMap[task.task_id] || {};
                              const hasPilotCancel = Number(cancelInfo.pilot_cancel_id) > 0;
                              const hasPilotPartial = Number(cancelInfo.pilot_partial_id) > 0;
                              const hasOpsCancel = Number(cancelInfo.ops_cancel_id) > 0;
                              const isCancelled = hasPilotCancel || hasOpsCancel;
                              const statusText = String(task.task_status_text || '').toLowerCase();
                              const hasPilotMetrics =
                                Number(task.task_fieldArea) > 0 ||
                                Number(task.task_sprayedArea) > 0 ||
                                Number(task.task_obstacleArea) > 0 ||
                                Number(task.task_marginArea) > 0 ||
                                Number(task.task_sprayedLiters) > 0 ||
                                Boolean(task.task_image);
                              const canPilotReset =
                                hasPilotCancel ||
                                hasPilotPartial ||
                                statusText === 'cancel' ||
                                statusText === 'complete' ||
                                hasPilotMetrics;

                              return (
                                <article
                                  key={`task-card-${task.task_id}`}
                                  className={`dep-task-card ${isCancelled ? 'dep-task-card--cancelled' : ''}`}
                                >
                                  <div className="dep-task-card-top">
                                    <div className="dep-task-card-title-row">
                                      <span className="dep-task-card-id">Task #{task.task_id}</span>
                                      <span className={`dep-task-chip ${getTaskChipClass(task.task_status_text)}`}>
                                        {task.task_status_text || '—'}
                                      </span>
                                      {hasPilotCancel && (
                                        <span className="dep-cancel-badge dep-cancel-badge--pilot">Pilot ✕</span>
                                      )}
                                      {!hasPilotCancel && hasPilotPartial && (
                                        <span className="dep-cancel-badge dep-cancel-badge--pilot">Pilot Partial</span>
                                      )}
                                      {hasOpsCancel && (
                                        <span className="dep-cancel-badge dep-cancel-badge--ops">OPS ✕</span>
                                      )}
                                    </div>
                                    <div className="dep-task-card-sub">
                                      <span>{field.field_name}</span>
                                      <span>·</span>
                                      <span>{task.drone_tag || '—'}</span>
                                      <span>·</span>
                                      <span>{task.pilot || '—'}</span>
                                      {field.field_pilots?.status === 'false' && (
                                        <span className="dep-no-pilot-chip">⚠ No Pilot</span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="dep-task-card-body">
                                    <div className="dep-metrics-compare">
                                      <div className="dep-metrics-col">
                                        <div className="dep-metrics-col-title">Pilot</div>
                                        <div className="dep-metrics-grid dep-metrics-grid--card">
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Field Area</span>
                                            <span className="dep-metric-value">
                                              {parseFloat(task.task_fieldArea || field.field_area || 0).toFixed(2)} Ha
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Sprayed Area</span>
                                            <span className="dep-metric-value">
                                              {parseFloat(task.task_sprayedArea || 0).toFixed(2)} Ha
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Obstacle</span>
                                            <span className="dep-metric-value">
                                              {parseFloat(task.task_obstacleArea || 0).toFixed(2)} Ha
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Margin</span>
                                            <span className="dep-metric-value">
                                              {parseFloat(task.task_marginArea || 0).toFixed(2)} Ha
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Liters</span>
                                            <span className="dep-metric-value">
                                              {parseFloat(task.task_sprayedLiters || 0).toFixed(2)}
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Plan Ha</span>
                                            <span className="dep-metric-value">{field.field_area} Ha</span>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="dep-metrics-col">
                                        <div className="dep-metrics-col-title">Opsroom (DJI)</div>
                                        <div className="dep-metrics-grid dep-metrics-grid--card">
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">DJI Field Area</span>
                                            <span className="dep-metric-value">
                                              {task.dji_field_area != null && task.dji_field_area !== ''
                                                ? `${parseFloat(task.dji_field_area || 0).toFixed(2)} Ha`
                                                : '—'}
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">DJI Spray Area</span>
                                            <span className="dep-metric-value">
                                              {task.dji_spraying_area != null && task.dji_spraying_area !== ''
                                                ? `${parseFloat(task.dji_spraying_area || 0).toFixed(2)} Ha`
                                                : '—'}
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">DJI Liters</span>
                                            <span className="dep-metric-value">
                                              {task.dji_spraying_litres != null && task.dji_spraying_litres !== ''
                                                ? parseFloat(task.dji_spraying_litres || 0).toFixed(2)
                                                : '—'}
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Fly Duration</span>
                                            <span className="dep-metric-value">
                                              {task.dji_flying_duration != null && task.dji_flying_duration !== ''
                                                ? `${parseFloat(task.dji_flying_duration || 0).toFixed(1)} min`
                                                : '—'}
                                            </span>
                                          </div>
                                          <div className="dep-metric-cell">
                                            <span className="dep-metric-label">Flights</span>
                                            <span className="dep-metric-value">
                                              {task.dji_no_of_flights != null && task.dji_no_of_flights !== ''
                                                ? parseFloat(task.dji_no_of_flights || 0).toFixed(0)
                                                : '—'}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="dep-map-links">
                                      {(() => {
                                        const pilotMap = String(task.task_image || '').trim();
                                        const opsMap =
                                          String(task.dji_image || '').trim() ||
                                          (task.image_crop
                                            ? getResourceUrl('DJI_SCREEN_IMAGE', task.image_crop)
                                            : '');
                                        return (
                                          <>
                                            <button
                                              type="button"
                                              className={`dep-map-link ${pilotMap ? 'dep-map-link--ok' : 'dep-map-link--missing'}`}
                                              disabled={!pilotMap}
                                              onClick={() => pilotMap && openImage(pilotMap)}
                                              title={pilotMap ? 'Open pilot map fullscreen' : 'No pilot map'}
                                            >
                                              pilot map {pilotMap ? '✅' : '❌'}
                                            </button>
                                            <button
                                              type="button"
                                              className={`dep-map-link ${opsMap ? 'dep-map-link--ok' : 'dep-map-link--missing'}`}
                                              disabled={!opsMap}
                                              onClick={() => opsMap && openImage(opsMap)}
                                              title={opsMap ? 'Open opsroom map fullscreen' : 'No opsroom map'}
                                            >
                                              opsroom map {opsMap ? '✅' : '❌'}
                                            </button>
                                          </>
                                        );
                                      })()}
                                    </div>
                                  </div>

                                  {hasPilotCancel && (
                                    <div className="dep-cancel-reason dep-cancel-reason-pilot">
                                      <span className="dep-cancel-reason-label">Pilot Cancel:</span>
                                      <span>{cancelInfo.pilot_cancel_reason || 'Unknown'}</span>
                                    </div>
                                  )}
                                  {hasPilotPartial && (
                                    <div className="dep-cancel-reason dep-cancel-reason-pilot">
                                      <span className="dep-cancel-reason-label">Pilot Partial:</span>
                                      <span>{cancelInfo.pilot_partial_reason || 'Unknown'}</span>
                                    </div>
                                  )}
                                  {hasOpsCancel && (
                                    <div className="dep-cancel-reason dep-cancel-reason-ops">
                                      <span className="dep-cancel-reason-label">OPS Cancel:</span>
                                      <span>{cancelInfo.ops_cancel_reason || 'Unknown'}</span>
                                    </div>
                                  )}

                                  <div className="dep-task-card-actions">
                                    <button
                                      className="dep-task-btn dep-task-btn--dji"
                                      onClick={() => handleTaskApproveClick(field.field_id, task)}
                                      disabled={taskLoading === task.task_id}
                                    >
                                      {taskLoading === task.task_id ? 'Loading…' : 'DJI'}
                                    </button>
                                    <button
                                      className={`dep-task-btn ${hasOpsCancel ? 'dep-task-btn--edit' : 'dep-task-btn--cancel'}`}
                                      onClick={() => handleCancelTaskClick(field.field_id, task)}
                                    >
                                      {hasOpsCancel ? 'Edit Cancel' : 'Cancel'}
                                    </button>
                                    {canPilotReset && (
                                      <button
                                        className="dep-task-btn dep-task-btn--reset"
                                        onClick={() => handleResetPilotCancel(field.field_id, task)}
                                        disabled={cancelSubmitting}
                                        title="Clear pilot data and set task back to pending"
                                      >
                                        Pilot Reset
                                      </button>
                                    )}
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })
                ) : (
                  <div className="dep-viewer-empty" style={{ flex: 'initial', padding: '40px 24px' }}>
                    <div className="dep-viewer-empty-icon" style={{ fontSize: 32 }}>📂</div>
                    <div className="dep-viewer-empty-title" style={{ fontSize: 16 }}>No divisions</div>
                    <div className="dep-viewer-empty-hint">This plan has no field divisions configured.</div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
        {/* Full-screen image modal - Using Portal to render outside component hierarchy */}
        {selectedImage && createPortal(
          <div className="image_modal" onClick={closeImage}>
            <div className="image_modal_content_wrapper" onClick={(e) => e.stopPropagation()}>
              <img
                src={selectedImage}
                alt="Full-screen"
                className="image_modal_content"
                style={{ transform: `rotate(${rotation}deg)` }}
              />
              <div className="image_modal_controls">
                <button className="image_modal_btn rotate_left" onClick={rotateLeft} title="Rotate Left">
                  ↺
                </button>
                <button className="image_modal_btn rotate_right" onClick={rotateRight} title="Rotate Right">
                  ↻
                </button>
                <button className="image_modal_btn download-btn" onClick={downloadImage} title="Download">
                  ⬇
                </button>
                <button className="image_modal_close" onClick={closeImage} title="Close">
                  ✕
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
        {showTaskPopup && currentTask && (
          <div className="task-popup-overlay" onClick={handleTaskPopupClose}>
            <div className="task-popup-content" onClick={(e) => e.stopPropagation()}>
              <div className="task-popup-header">
                <div className="task-popup-header-top">
                  <h3>{currentField?.field_name || 'Unknown Field'} - TaskID: {currentTask.task_id} | {currentField?.field_area || currentTask.task_fieldArea || 'N/A'} Ha</h3>
                  <button
                    className="submit-button2"
                    style={{
                      background: existingReportData
                        ? existingReportData.status === 'a'
                          ? '#2fc653'
                          : existingReportData.status === 'r'
                            ? '#ff4d4f'
                            : existingReportData.status === 'p'
                              ? '#948F62FF'
                              : '#004B71'
                        : '#004B71',
                      color: '#fff',
                      border: existingReportData ? '1.5px solid #888' : undefined,
                    }}
                    onClick={() => setShowReportPopup(true)}
                  >
                    Report
                  </button>
                  <button className="close-button" onClick={handleTaskPopupClose}>✖</button>
                </div>
                <div className="task-top-line">
                  <span className="status-badge">Status: {currentTask.task_status_text}</span>
                  <span>Drone: {currentTask.drone_tag}</span>
                  <span>Pilot: {currentTask.pilot}</span>
                  <span>Mobile: {currentTask.mobile_no}</span>
                </div>
              </div>
              <div className="task-popup-body">
                <div className="task-images-section">
                  <div className="image-cards-row">
                    <div className="image-card2">
                      <h4>Task Image</h4>
                      <img
                        src={currentTask.task_image || '/assets/images/no-plan-found.png'}
                        alt="Task"
                        className="popup-image"
                        onClick={() => openImage(currentTask.task_image)}
                      />
                      {!String(currentTask.task_image || '').trim() && (
                        <span style={{ color: '#dc2626', fontSize: '12px', marginTop: '6px', display: 'block' }}>
                          Task Image is required to submit DJI data.
                        </span>
                      )}
                    </div>
                    <div className="image-card2">
                      <h4>DJI Map</h4>
                      <img
                        src={djiMapDisplayUrl || '/assets/images/no-plan-found.png'}
                        alt="DJI map"
                        className="popup-image"
                        onClick={() => {
                          if (djiMapDisplayUrl) openImage(djiMapDisplayUrl);
                        }}
                      />
                      <label className="dayend-map-upload-btn">
                        {djiMapDisplayUrl ? 'Change map image' : 'Choose map image'}
                        <input type="file" accept={DJI_MAP_ACCEPT} onChange={handleDjiMapFileChange} hidden />
                      </label>
                      {hasPendingDjiMap ? (
                        <span className="dayend-map-upload-note">
                          {djiMapFile ? djiMapFile.name : 'Using pilot task image'} — saved when you click Upload
                          <button type="button" className="dayend-map-clear" onClick={clearPendingDjiMap}>
                            Remove
                          </button>
                        </span>
                      ) : !getSavedDjiImageUrl() ? (
                        <span className="dayend-map-upload-note dayend-map-upload-note--required">
                          DJI map image is required to upload.
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="dayend-apply-pilot">
                  <button
                    type="button"
                    className="dayend-apply-pilot-btn"
                    onClick={handleApplyPilotData}
                    disabled={!pilotDataAvailable || isSubmitting}
                    title="Copy pilot field area, sprayed area and task image into the DJI side"
                  >
                    Apply pilot data
                  </button>
                  <span className="dayend-apply-pilot-hint">
                    {pilotDataApplied
                      ? 'Pilot values and task image copied to the DJI side. Review them, then click Upload to save as ops room data.'
                      : pilotDataAvailable
                        ? 'If the pilot entered correct data, copy the values and task image to the DJI side. Nothing is saved until you click Upload.'
                        : 'No pilot data available for this task.'}
                  </span>
                </div>
                <div className="data-grid">
                  <div className="data-row">
                    <div className="data-item">
                      <label>Pilot Field Area (Ha):</label>
                      <input
                        type="number"
                        value={currentTask.task_fieldArea}
                        readOnly
                        disabled
                      />
                      {!Number(currentTask.task_fieldArea || currentField?.field_area || 0) && (
                        <span style={{ color: '#dc2626', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                          Pilot Field Area (Ha) is required.
                        </span>
                      )}
                    </div>
                    <div className="data-item">
                      <label>DJI Field Area (Ha):</label>
                      <input
                        type="number"
                        value={djiData.dji_field_area}
                        onChange={(e) =>
                          setDjiData((prev) => ({
                            ...prev,
                            dji_field_area: e.target.value,
                          }))
                        }
                        style={{
                          borderColor: parseFloat(djiData.dji_field_area) > parseFloat(currentField?.field_area || currentTask.task_fieldArea || 0) ? '#ef4444' : ''
                        }}
                      />
                      {parseFloat(djiData.dji_field_area) > parseFloat(currentField?.field_area || currentTask.task_fieldArea || 0) && (
                        <span style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                          Cannot exceed field size ({currentField?.field_area || currentTask.task_fieldArea} Ha)
                        </span>
                      )}
                      {taskPopupPartialInfo?.belowThreshold ? (
                        <span className="partial-threshold-hint-dayend">
                          DJI field area is {taskPopupPartialInfo.pct}% of pilot field area (below 70%). Save a
                          partial (h) cancel reason before submitting DJI data.
                        </span>
                      ) : taskPopupPartialInfo && taskPopupPartialInfo.djiArea > 0 ? (
                        <span className="partial-threshold-ok-dayend">
                          {taskPopupPartialInfo.pct}% (70% minimum for full completion).
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="data-row">
                    <div className="data-item">
                      <label>Pilot Sprayed Area (Ha):</label>
                      <input
                        type="number"
                        value={currentTask.task_sprayedArea}
                        readOnly
                        disabled
                      />
                    </div>
                    <div className="data-item">
                      <label>DJI Spraying Area (Ha) <span style={{ fontWeight: 400 }}>(optional)</span>:</label>
                      <input
                        type="number"
                        min="0"
                        placeholder="0"
                        value={djiData.dji_spraying_area}
                        onChange={(e) =>
                          setDjiData((prev) => ({
                            ...prev,
                            dji_spraying_area: e.target.value,
                          }))
                        }
                        style={{
                          borderColor: parseFloat(djiData.dji_spraying_area) > parseFloat(currentField?.field_area || currentTask.task_fieldArea || 0) ? '#ef4444' : ''
                        }}
                      />
                      {parseFloat(djiData.dji_spraying_area) > parseFloat(currentField?.field_area || currentTask.task_fieldArea || 0) && (
                        <span style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                          Cannot exceed field size ({currentField?.field_area || currentTask.task_fieldArea} Ha)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="data-row">
                    <div className="data-item">
                      <label>Pilot Sprayed Liters:</label>
                      <input
                        type="number"
                        value={currentTask.task_sprayedLiters}
                        readOnly
                        disabled
                      />
                    </div>
                    <div className="data-item">
                      <label>DJI Sprayed Liters (auto):</label>
                      <input
                        type="number"
                        value={hasRequiredPositiveNumber(djiData.dji_field_area) ? calcDjiSprayedLitres(djiData.dji_field_area) : ''}
                        readOnly
                        disabled
                      />
                      <span style={{ color: '#64748b', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                        DJI Field Area × {DJI_LITRES_PER_HA}
                      </span>
                    </div>
                  </div>
                  <div className="data-row submit-row">
                    <button
                      className="submit-button"
                      onClick={handleSubmit}
                      disabled={
                        isSubmitting ||
                        !Number(currentTask?.task_fieldArea || currentField?.field_area || 0) ||
                        !String(currentTask?.task_image || '').trim() ||
                        (!hasPendingDjiMap && !getSavedDjiImageUrl()) ||
                        !hasRequiredPositiveNumber(djiData.dji_field_area) ||
                        parseFloat(djiData.dji_spraying_area) < 0 ||
                        parseFloat(djiData.dji_field_area) > parseFloat(currentField?.field_area || currentTask.task_fieldArea || 0) ||
                        parseFloat(djiData.dji_spraying_area) > parseFloat(currentField?.field_area || currentTask.task_fieldArea || 0)
                      }
                    >
                      {isSubmitting ? 'Uploading...' : 'Upload'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {showReportPopup && currentTask && (
          <div className="task-popup-overlay" onClick={() => setShowReportPopup(false)}>
            <div className="task-popup-content" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
              <button className="close-button" onClick={() => setShowReportPopup(false)}>✖</button>
              <h3>Report Task - ID: {currentTask.task_id}</h3>
              {reportLoading ? (
                <div style={{ textAlign: 'center', margin: '32px 0' }}>Loading...</div>
              ) : (
                <>
                  {existingReportData ? (
                    <>
                      <div style={{ marginBottom: 16 }}>
                        <label style={{ fontWeight: 600 }}>Explanation:</label>
                        <textarea
                          value={reportDescription}
                          onChange={e => setReportDescription(e.target.value)}
                          rows={3}
                          style={{ width: '100%', resize: 'vertical', marginTop: 4 }}
                          placeholder="Describe the issue..."
                        />
                      </div>
                      <div style={{ marginBottom: 16 }}>
                        <label style={{ fontWeight: 600 }}>Select Reason(s):</label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, maxWidth: 320 }}>
                          {reportReasons.map((r) => {
                            const selected = selectedReportReasons.includes(String(r.id));
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  setSelectedReportReasons(prev =>
                                    selected ? prev.filter(id => id !== String(r.id)) : [...prev, String(r.id)]
                                  );
                                }}
                                style={{
                                  padding: '6px 16px',
                                  borderRadius: 16,
                                  border: selected ? '1.5px solid #2fc653' : '1px solid #ccc',
                                  background: selected ? '#eaffea' : '#fff',
                                  color: '#222',
                                  fontWeight: 500,
                                  fontSize: 15,
                                  cursor: 'pointer',
                                  outline: 'none',
                                  transition: 'background 0.15s, border 0.15s',
                                  boxShadow: selected ? '0 1px 4px #2fc65322' : 'none',
                                  minWidth: 80,
                                }}
                              >
                                {r.reason}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        className="submit-button"
                        style={{ width: '100%' }}
                        onClick={async () => {
                          setReportSubmitting(true);
                          try {
                            const res = await submitTaskFlag({
                              taskId: currentTask.task_id,
                              reason: reportDescription,
                              reasonList: selectedReportReasons,
                            }).unwrap();
                            if (res && res.status === 'true') {
                              toast.success('Report submitted successfully');
                              await updateReportDataAfterSubmission(currentTask.task_id);
                              setShowReportPopup(false);
                            } else {
                              toast.error('Failed to submit report');
                            }
                          } catch (err) {
                            toast.error('Error submitting report');
                          } finally {
                            setReportSubmitting(false);
                          }
                        }}
                        disabled={
                          reportSubmitting ||
                          !reportDescription.trim() ||
                          selectedReportReasons.length === 0
                        }
                      >
                        {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                      </button>
                    </>
                  ) : (
                    <>
                      <div style={{ marginBottom: 16 }}>
                        <label style={{ fontWeight: 600 }}>Select Reason(s):</label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, maxWidth: 320 }}>
                          {reportReasons.map((r) => {
                            const selected = selectedReportReasons.includes(String(r.id));
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  setSelectedReportReasons(prev =>
                                    selected ? prev.filter(id => id !== String(r.id)) : [...prev, String(r.id)]
                                  );
                                }}
                                style={{
                                  padding: '6px 16px',
                                  borderRadius: 16,
                                  border: selected ? '1.5px solid #2fc653' : '1px solid #ccc',
                                  background: selected ? '#eaffea' : '#fff',
                                  color: '#222',
                                  fontWeight: 500,
                                  fontSize: 15,
                                  cursor: 'pointer',
                                  outline: 'none',
                                  transition: 'background 0.15s, border 0.15s',
                                  boxShadow: selected ? '0 1px 4px #2fc65322' : 'none',
                                  minWidth: 80,
                                }}
                              >
                                {r.reason}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div style={{ marginBottom: 16 }}>
                        <label style={{ fontWeight: 600 }}>Explanation:</label>
                        <textarea
                          value={reportDescription}
                          onChange={e => setReportDescription(e.target.value)}
                          rows={3}
                          style={{ width: '100%', resize: 'vertical', marginTop: 4 }}
                          placeholder="Describe the issue..."
                        />
                      </div>
                      <button
                        className="submit-button"
                        style={{ width: '100%' }}
                        onClick={async () => {
                          setReportSubmitting(true);
                          try {
                            const res = await submitTaskFlag({
                              taskId: currentTask.task_id,
                              reason: reportDescription,
                              reasonList: selectedReportReasons,
                            }).unwrap();
                            if (res && res.status === 'true') {
                              toast.success('Report submitted successfully');
                              await updateReportDataAfterSubmission(currentTask.task_id);
                              setShowReportPopup(false);
                            } else {
                              toast.error('Failed to submit report');
                            }
                          } catch (err) {
                            toast.error('Error submitting report');
                          } finally {
                            setReportSubmitting(false);
                          }
                        }}
                        disabled={
                          reportSubmitting ||
                          !reportDescription.trim() ||
                          selectedReportReasons.length === 0
                        }
                      >
                        {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}

      {/* ─── Cancel Task Popup ─── */}
      {showCancelPopup && createPortal(
        <div className="cancel-task-overlay" onClick={() => !cancelSubmitting && setShowCancelPopup(false)}>
          <div className="cancel-task-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cancel-task-header">
              <h3>
                {isOpsCancelEditMode()
                  ? 'Edit ops cancel reason'
                  : cancelPopupMode === 'partial'
                    ? 'Partial completion reason'
                    : 'Cancel Task'}
              </h3>
              <button className="cancel-task-close" onClick={() => !cancelSubmitting && setShowCancelPopup(false)}>×</button>
            </div>
            <div className="cancel-task-body">
              <p className="cancel-task-label">
                {isOpsCancelEditMode()
                  ? 'Choose a different reason if needed:'
                  : cancelPopupMode === 'partial'
                    ? 'DJI field area is below 70%. Select a partially completed reason (flag h):'
                    : 'Select a cancellation reason:'}
              </p>
              {isOpsCancelEditMode() ? (
                <p className="cancel-task-hint">
                  Change the reason below and click <strong>Update Reason</strong>, or use{' '}
                  <strong>Remove cancellation</strong> if this was added by mistake.
                </p>
              ) : cancelPopupMode === 'partial' ? (
                <p className="cancel-task-hint cancel-task-hint-partial">
                  Only partially completed (h) reasons are listed here. Use Cancel Task on the task row for full
                  cancel (c) reasons.
                </p>
              ) : null}
              {cancelPopupMode === 'direct' ? (
                <div className="cancel-reason-flag-filter-wrap">
                  <label className="cancel-reason-flag-filter-label" htmlFor="cancel-reason-flag-filter">
                    Reason type
                  </label>
                  <select
                    id="cancel-reason-flag-filter"
                    className="cancel-reason-flag-filter"
                    value={cancelReasonFlagFilter}
                    onChange={handleCancelReasonFlagFilterChange}
                    disabled={cancelSubmitting}
                  >
                    <option value="">All Flags</option>
                    <option value="h">Partially (h)</option>
                    <option value="c">Cancel (c)</option>
                  </select>
                </div>
              ) : null}
              {(() => {
                const pilotSuggested = cancelTaskId ? getPilotSuggestedReason(cancelTaskId) : null;
                const pilotReasonId = Number(pilotSuggested?.id) || 0;
                const baseReasons = [...(cancelReasons || [])];
                const pilotInList =
                  pilotReasonId > 0 && baseReasons.some((r) => Number(r.id) === pilotReasonId);
                // Keep pilot pick selectable even if current flag filter excludes it
                if (pilotSuggested && pilotReasonId > 0 && !pilotInList) {
                  baseReasons.unshift({
                    id: pilotReasonId,
                    reason: pilotSuggested.text || `Reason #${pilotReasonId}`,
                    flag: pilotSuggested.kind === 'partial' ? 'h' : 'c',
                  });
                }
                const sortedReasons = baseReasons.sort((a, b) => {
                  const aIsPilot = pilotReasonId > 0 && Number(a.id) === pilotReasonId;
                  const bIsPilot = pilotReasonId > 0 && Number(b.id) === pilotReasonId;
                  if (aIsPilot && !bIsPilot) return -1;
                  if (!aIsPilot && bIsPilot) return 1;
                  return Number(a.id) - Number(b.id);
                });

                return (
                  <>
                    {pilotSuggested && (
                      <div className="cancel-pilot-suggestion">
                        <span className="cancel-pilot-suggestion-label">
                          Pilot {pilotSuggested.kind === 'partial' ? 'partial' : 'cancel'} reason
                        </span>
                        <span className="cancel-pilot-suggestion-text">
                          {pilotSuggested.text || `Reason #${pilotReasonId}`}
                        </span>
                        {Number(selectedCancelReason) !== pilotReasonId && (
                          <button
                            type="button"
                            className="cancel-pilot-suggestion-use"
                            onClick={() => setSelectedCancelReason(pilotReasonId)}
                            disabled={cancelSubmitting}
                          >
                            Use this
                          </button>
                        )}
                      </div>
                    )}
                    <div className="cancel-reasons-list">
                      {sortedReasons.map((r) => {
                        const isPilotPick = pilotReasonId > 0 && Number(r.id) === pilotReasonId;
                        const isSelected = Number(selectedCancelReason) === Number(r.id);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            className={`cancel-reason-item${isSelected ? ' selected' : ''}${isPilotPick ? ' cancel-reason-item--pilot' : ''}`}
                            onClick={() => handleCancelReasonSelect(r.id)}
                          >
                            <span className="cancel-reason-radio">
                              {isSelected ? '●' : '○'}
                            </span>
                            <span className="cancel-reason-text">
                              {r.reason}
                              {r.flag ? (
                                <span className="cancel-reason-flag-tag"> ({String(r.flag).toLowerCase()})</span>
                              ) : null}
                              {isPilotPick ? (
                                <span className="cancel-reason-pilot-tag">Pilot picked</span>
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                      {sortedReasons.length === 0 && (
                        <p className="cancel-no-reasons">No reasons available for this filter.</p>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="cancel-task-footer">
              <div className="cancel-task-footer-actions">
                {isOpsCancelEditMode() ? (
                  <button
                    type="button"
                    className="cancel-task-btn-remove"
                    onClick={handleRemoveOpsCancelClick}
                    disabled={cancelSubmitting}
                  >
                    {cancelSubmitting ? 'Working...' : 'Remove cancellation'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cancel-task-btn-secondary"
                  onClick={() => setShowCancelPopup(false)}
                  disabled={cancelSubmitting}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="cancel-task-btn-danger"
                  onClick={handleCancelTaskSubmit}
                  disabled={!Number(selectedCancelReason) || cancelSubmitting}
                >
                  {cancelSubmitting
                    ? 'Saving...'
                    : isOpsCancelEditMode()
                      ? 'Update Reason'
                      : 'Confirm Cancel'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {removeOpsCancelConfirm && createPortal(
        <div
          className="dayend-confirm-overlay"
          onClick={() => !cancelSubmitting && setRemoveOpsCancelConfirm(null)}
        >
          <div className="dayend-confirm-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h4 className="dayend-confirm-title">Remove ops cancel reason?</h4>
            {removeOpsCancelConfirm.currentReason ? (
              <p className="dayend-confirm-current">
                <span className="dayend-confirm-current-label">Current:</span>{' '}
                {removeOpsCancelConfirm.currentReason}
              </p>
            ) : null}
            <p className="dayend-confirm-message">
              The task will no longer show as ops cancelled.
            </p>
            <div className="dayend-confirm-actions">
              <button
                type="button"
                className="cancel-task-btn-secondary"
                onClick={() => setRemoveOpsCancelConfirm(null)}
                disabled={cancelSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="cancel-task-btn-danger"
                onClick={confirmRemoveOpsCancel}
                disabled={cancelSubmitting}
              >
                {cancelSubmitting ? 'Working...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {confirmDialog}
    </div>
  );
};

export default DayEndProcess;