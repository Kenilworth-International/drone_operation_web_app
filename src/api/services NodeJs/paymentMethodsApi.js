import { baseApi } from '../baseApi';
import { nodeBackendBaseQuery } from './nodeBackendConfig';

export const paymentMethodsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPaymentMethods: builder.query({
      queryFn: async ({ include_inactive = false } = {}) => {
        const q = include_inactive ? '?include_inactive=1' : '';
        const result = await nodeBackendBaseQuery(
          { url: `/api/payment-methods${q}`, method: 'GET' },
          {},
          {}
        );
        if (result.error) return result;
        return { data: result.data?.data || [] };
      },
      providesTags: ['PaymentMethods'],
    }),

    createPaymentMethod: builder.mutation({
      queryFn: async (body) =>
        nodeBackendBaseQuery({ url: '/api/payment-methods', method: 'POST', body }, {}, {}),
      invalidatesTags: ['PaymentMethods'],
    }),

    updatePaymentMethod: builder.mutation({
      queryFn: async ({ id, ...body }) =>
        nodeBackendBaseQuery({ url: `/api/payment-methods/${id}`, method: 'PUT', body }, {}, {}),
      invalidatesTags: ['PaymentMethods'],
    }),
  }),
});

export const {
  useGetPaymentMethodsQuery,
  useCreatePaymentMethodMutation,
  useUpdatePaymentMethodMutation,
} = paymentMethodsApi;
