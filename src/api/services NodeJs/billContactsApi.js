import { baseApi } from '../baseApi';
import { nodeBackendBaseQuery } from './nodeBackendConfig';

async function post(url, body) {
  const result = await nodeBackendBaseQuery({ url, method: 'POST', body }, {}, {});
  if (result.error) return result;
  return { data: result.data?.data ?? result.data };
}

export const billContactsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listPlantationBillContacts: builder.query({
      queryFn: async (plantationId) =>
        post('/api/bill-contacts/plantation/list', { plantationId }),
      providesTags: (_r, _e, plantationId) => [
        { type: 'BillContacts', id: `p-${plantationId}` },
      ],
    }),
    createPlantationBillContact: builder.mutation({
      queryFn: async ({ plantationId, ...body }) =>
        post('/api/bill-contacts/plantation/create', { plantationId, ...body }),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'BillContacts', id: `p-${arg.plantationId}` },
        'Plantations',
      ],
    }),
    updatePlantationBillContact: builder.mutation({
      queryFn: async (body) => post('/api/bill-contacts/plantation/update', body),
      invalidatesTags: ['BillContacts', 'Plantations'],
    }),
    deletePlantationBillContact: builder.mutation({
      queryFn: async ({ id, plantationId }) =>
        post('/api/bill-contacts/plantation/delete', { id, plantationId }),
      invalidatesTags: ['BillContacts', 'Plantations'],
    }),
    listEstateBillContacts: builder.query({
      queryFn: async (estateId) => post('/api/bill-contacts/estate/list', { estateId }),
      providesTags: (_r, _e, estateId) => [{ type: 'BillContacts', id: `e-${estateId}` }],
    }),
    createEstateBillContact: builder.mutation({
      queryFn: async ({ estateId, ...body }) =>
        post('/api/bill-contacts/estate/create', { estateId, ...body }),
      invalidatesTags: (_r, _e, arg) => [{ type: 'BillContacts', id: `e-${arg.estateId}` }],
    }),
    updateEstateBillContact: builder.mutation({
      queryFn: async (body) => post('/api/bill-contacts/estate/update', body),
      invalidatesTags: ['BillContacts'],
    }),
    deleteEstateBillContact: builder.mutation({
      queryFn: async ({ id }) => post('/api/bill-contacts/estate/delete', { id }),
      invalidatesTags: ['BillContacts'],
    }),
    listEstatesForPlantationBill: builder.query({
      queryFn: async (plantationId) =>
        post('/api/bill-contacts/estates-for-plantation', { plantationId }),
      providesTags: (_r, _e, plantationId) => [
        { type: 'BillContacts', id: `estates-${plantationId}` },
      ],
    }),
    getEstateBillDetail: builder.query({
      queryFn: async (estateId) => post('/api/bill-contacts/estate/detail', { estateId }),
      providesTags: (_r, _e, estateId) => [
        { type: 'BillContacts', id: `detail-${estateId}` },
        { type: 'BillContacts', id: `e-${estateId}` },
      ],
    }),
    updateEstateBillProfile: builder.mutation({
      queryFn: async (body) => post('/api/bill-contacts/estate/profile-update', body),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'BillContacts', id: `detail-${arg.estateId}` },
        { type: 'BillContacts', id: `estates-${arg.plantationId || ''}` },
      ],
    }),
    getInvoiceBillRecipients: builder.mutation({
      queryFn: async (body) => post('/api/bill-contacts/invoice-recipients', body),
    }),
  }),
});

export const {
  useListPlantationBillContactsQuery,
  useCreatePlantationBillContactMutation,
  useUpdatePlantationBillContactMutation,
  useDeletePlantationBillContactMutation,
  useListEstateBillContactsQuery,
  useCreateEstateBillContactMutation,
  useUpdateEstateBillContactMutation,
  useDeleteEstateBillContactMutation,
  useListEstatesForPlantationBillQuery,
  useLazyListEstatesForPlantationBillQuery,
  useGetEstateBillDetailQuery,
  useUpdateEstateBillProfileMutation,
  useGetInvoiceBillRecipientsMutation,
} = billContactsApi;
