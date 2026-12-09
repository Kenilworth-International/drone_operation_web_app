import { baseApi } from '../baseApi';
import { nodeBackendBaseQuery } from './nodeBackendConfig';

export const workshopEstimateApprovalsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getWorkshopEstimateApprovals: builder.query({
      queryFn: async (status = 'pending') => {
        const q = status ? `?status=${encodeURIComponent(status)}` : '';
        const result = await nodeBackendBaseQuery(
          { url: `/api/workshop-estimate-approvals${q}`, method: 'GET' },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || [] };
      },
      providesTags: ['WorkshopEstimateApprovals'],
    }),
    submitWorkshopEstimate: builder.mutation({
      queryFn: async (body) => {
        const result = await nodeBackendBaseQuery(
          { url: '/api/workshop-estimate-approvals/submit', method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['WorkshopEstimateApprovals', 'Maintenance', 'VehicleApp'],
    }),
    decideWorkshopEstimate: builder.mutation({
      queryFn: async ({ id, ...body }) => {
        const result = await nodeBackendBaseQuery(
          { url: `/api/workshop-estimate-approvals/${id}/decide`, method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['WorkshopEstimateApprovals', 'Maintenance'],
    }),
  }),
});

export const {
  useGetWorkshopEstimateApprovalsQuery,
  useSubmitWorkshopEstimateMutation,
  useDecideWorkshopEstimateMutation,
} = workshopEstimateApprovalsApi;
