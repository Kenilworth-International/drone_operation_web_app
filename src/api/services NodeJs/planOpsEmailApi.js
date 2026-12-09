import { baseApi } from '../baseApi';
import { nodeBackendBaseQuery } from './nodeBackendConfig';

export const planOpsEmailApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPlanOpsEmailSettings: builder.query({
      queryFn: async () => {
        const result = await nodeBackendBaseQuery(
          { url: '/api/plan-ops-email/settings', method: 'GET' },
          {},
          {}
        );
        if (result.error) return result;
        return {
          data: result.data?.data || {
            autoEnabled: true,
            showManualSend: true,
            showResendHistory: true,
          },
        };
      },
      providesTags: ['PlanOpsEmails'],
    }),
    listPlanOpsEmailHistory: builder.query({
      queryFn: async ({
        plantationId,
        estateId,
        planId,
        status,
        q,
        limit = 200,
        offset = 0,
      } = {}) => {
        const params = new URLSearchParams();
        if (plantationId) params.set('plantationId', String(plantationId));
        if (estateId) params.set('estateId', String(estateId));
        if (planId) params.set('planId', String(planId));
        if (status) params.set('status', String(status));
        if (q) params.set('q', String(q));
        if (limit != null) params.set('limit', String(limit));
        if (offset != null) params.set('offset', String(offset));
        const qs = params.toString();
        const result = await nodeBackendBaseQuery(
          {
            url: `/api/plan-ops-email/email-history${qs ? `?${qs}` : ''}`,
            method: 'GET',
          },
          {},
          {}
        );
        if (result.error) return result;
        return { data: result.data?.data || { total: 0, rows: [] } };
      },
      providesTags: ['PlanOpsEmails'],
    }),
    retryPlanOpsEmail: builder.mutation({
      queryFn: async ({ logId }) => {
        const result = await nodeBackendBaseQuery(
          {
            url: '/api/plan-ops-email/email-history/retry',
            method: 'POST',
            body: { logId },
          },
          {},
          {}
        );
        if (result.error) return result;
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['PlanOpsEmails'],
    }),
    sendPlanOpsEmailNow: builder.mutation({
      queryFn: async ({ planId }) => {
        const result = await nodeBackendBaseQuery(
          {
            url: '/api/plan-ops-email/send-now',
            method: 'POST',
            body: { planId },
          },
          {},
          {}
        );
        if (result.error) return result;
        return { data: result.data?.data || result.data || null };
      },
      invalidatesTags: ['PlanOpsEmails'],
    }),
  }),
});

export const {
  useGetPlanOpsEmailSettingsQuery,
  useListPlanOpsEmailHistoryQuery,
  useRetryPlanOpsEmailMutation,
  useSendPlanOpsEmailNowMutation,
} = planOpsEmailApi;
