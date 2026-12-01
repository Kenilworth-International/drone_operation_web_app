import { baseApi } from '../baseApi';
import { nodeBackendBaseQuery } from './nodeBackendConfig';

async function post(url, body = {}) {
  const result = await nodeBackendBaseQuery({ url, method: 'POST', body }, {}, {});
  if (result.error) return result;
  return { data: result.data?.data ?? result.data };
}

async function get(url) {
  const result = await nodeBackendBaseQuery({ url, method: 'GET' }, {}, {});
  if (result.error) return result;
  return { data: result.data?.data ?? result.data };
}

export const systemMailApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listSystemMailProfiles: builder.query({
      queryFn: async () => get('/api/system-mail/profiles'),
      providesTags: ['SystemMailProfiles'],
    }),
    createSystemMailProfile: builder.mutation({
      queryFn: async (body) => post('/api/system-mail/profiles/create', body),
      invalidatesTags: ['SystemMailProfiles'],
    }),
    updateSystemMailProfile: builder.mutation({
      queryFn: async (body) => post('/api/system-mail/profiles/update', body),
      invalidatesTags: ['SystemMailProfiles'],
    }),
    deactivateSystemMailProfile: builder.mutation({
      queryFn: async ({ id }) => post('/api/system-mail/profiles/deactivate', { id }),
      invalidatesTags: ['SystemMailProfiles'],
    }),
    testSystemMailProfile: builder.mutation({
      queryFn: async (body) => post('/api/system-mail/profiles/test', body),
    }),
    listSystemMailTemplates: builder.query({
      queryFn: async () => get('/api/system-mail/templates'),
      providesTags: ['SystemMailTemplates'],
    }),
    updateSystemMailTemplate: builder.mutation({
      queryFn: async (body) => post('/api/system-mail/templates/update', body),
      invalidatesTags: ['SystemMailTemplates'],
    }),
  }),
});

export const {
  useListSystemMailProfilesQuery,
  useCreateSystemMailProfileMutation,
  useUpdateSystemMailProfileMutation,
  useDeactivateSystemMailProfileMutation,
  useTestSystemMailProfileMutation,
  useListSystemMailTemplatesQuery,
  useUpdateSystemMailTemplateMutation,
} = systemMailApi;
