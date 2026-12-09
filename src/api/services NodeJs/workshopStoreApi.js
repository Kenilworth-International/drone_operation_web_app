import { baseApi } from '../baseApi';
import { nodeBackendBaseQuery } from './nodeBackendConfig';

export const workshopStoreApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getWorkshopStoreBalances: builder.query({
      queryFn: async () => {
        const result = await nodeBackendBaseQuery(
          { url: '/api/workshop-store/balances', method: 'GET' },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || [] };
      },
      providesTags: ['WorkshopStore'],
    }),
    receiveWorkshopStore: builder.mutation({
      queryFn: async (body) => {
        const result = await nodeBackendBaseQuery(
          { url: '/api/workshop-store/receive', method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['WorkshopStore'],
    }),
    issueWorkshopStore: builder.mutation({
      queryFn: async (body) => {
        const result = await nodeBackendBaseQuery(
          { url: '/api/workshop-store/issue', method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['WorkshopStore'],
    }),
    getWorkshopStoreIssuesByMaintenance: builder.query({
      queryFn: async (maintenanceId) => {
        const result = await nodeBackendBaseQuery(
          { url: `/api/workshop-store/issues/by-maintenance/${maintenanceId}`, method: 'GET' },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || [] };
      },
      providesTags: ['WorkshopStore'],
    }),
    returnWorkshopStoreIssue: builder.mutation({
      queryFn: async ({ id, ...body }) => {
        const result = await nodeBackendBaseQuery(
          { url: `/api/workshop-store/issues/${id}/return`, method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['WorkshopStore'],
    }),
    settleWorkshopStoreIssue: builder.mutation({
      queryFn: async ({ id, ...body }) => {
        const result = await nodeBackendBaseQuery(
          { url: `/api/workshop-store/issues/${id}/settle`, method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['WorkshopStore'],
    }),
    requestMoreWorkshopStore: builder.mutation({
      queryFn: async (body) => {
        const result = await nodeBackendBaseQuery(
          { url: '/api/workshop-store/request-more', method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
      invalidatesTags: ['WorkshopStore'],
    }),
    getInventoryItemPrices: builder.query({
      queryFn: async (inventoryItemId) => {
        const result = await nodeBackendBaseQuery(
          { url: `/api/workshop-store/prices/${inventoryItemId}`, method: 'GET' },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || { current: null, history: [] } };
      },
    }),
    addInventoryItemPrice: builder.mutation({
      queryFn: async (body) => {
        const result = await nodeBackendBaseQuery(
          { url: '/api/workshop-store/prices', method: 'POST', body },
          {},
          {}
        );
        if (result.error) return { error: result.error };
        return { data: result.data?.data || null };
      },
    }),
  }),
});

export const {
  useGetWorkshopStoreBalancesQuery,
  useReceiveWorkshopStoreMutation,
  useIssueWorkshopStoreMutation,
  useGetWorkshopStoreIssuesByMaintenanceQuery,
  useReturnWorkshopStoreIssueMutation,
  useSettleWorkshopStoreIssueMutation,
  useRequestMoreWorkshopStoreMutation,
  useGetInventoryItemPricesQuery,
  useAddInventoryItemPriceMutation,
} = workshopStoreApi;
