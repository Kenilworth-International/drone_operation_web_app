import { baseApi } from '../baseApi';
import { nodeBackendBaseQuery, getNodeBackendUrl, getToken } from './nodeBackendConfig';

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

async function postForm(url, formData) {
  const result = await fetch(`${getNodeBackendUrl()}${url}`, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${getToken() || ''}`,
    },
    body: formData,
  });
  const json = await result.json().catch(() => ({}));
  if (!result.ok || json.status === false) {
    return { error: { status: result.status, data: json } };
  }
  return { data: json.data !== undefined ? json.data : json };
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
    listSystemMailFooters: builder.query({
      queryFn: async () => get('/api/system-mail/footers'),
      providesTags: ['SystemMailFooters'],
    }),
    createSystemMailFooter: builder.mutation({
      queryFn: async (body) => post('/api/system-mail/footers/create', body),
      invalidatesTags: ['SystemMailFooters', 'SystemMailTemplates'],
    }),
    updateSystemMailFooter: builder.mutation({
      queryFn: async (body) => post('/api/system-mail/footers/update', body),
      invalidatesTags: ['SystemMailFooters', 'SystemMailTemplates'],
    }),
    deactivateSystemMailFooter: builder.mutation({
      queryFn: async ({ id }) => post('/api/system-mail/footers/deactivate', { id }),
      invalidatesTags: ['SystemMailFooters', 'SystemMailTemplates'],
    }),
    uploadSystemMailFooterImage: builder.mutation({
      queryFn: async (formData) => postForm('/api/system-mail/footers/upload-image', formData),
    }),
    listSystemMailFunctions: builder.query({
      queryFn: async () => get('/api/system-mail/functions'),
      providesTags: ['SystemMailFunctions'],
    }),
    updateSystemMailFunction: builder.mutation({
      queryFn: async (body) => post('/api/system-mail/functions/update', body),
      invalidatesTags: ['SystemMailFunctions', 'PlanOpsEmails'],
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
  useListSystemMailFootersQuery,
  useCreateSystemMailFooterMutation,
  useUpdateSystemMailFooterMutation,
  useDeactivateSystemMailFooterMutation,
  useUploadSystemMailFooterImageMutation,
  useListSystemMailFunctionsQuery,
  useUpdateSystemMailFunctionMutation,
} = systemMailApi;
