import axios from "axios";

// Pure JWT auth, no cookies — matches the backend exactly (see backend's
// AUTH rewrite: access token 15min, refresh token 7d, both returned in the
// response body, never a cookie). Client owns storage + attaching the header.
const ACCESS_TOKEN_KEY = "df360_access_token";
const REFRESH_TOKEN_KEY = "df360_refresh_token";

export const tokenStore = {
  getAccess: () => localStorage.getItem(ACCESS_TOKEN_KEY),
  getRefresh: () => localStorage.getItem(REFRESH_TOKEN_KEY),
  set: (accessToken, refreshToken) => {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  },
  clear: () => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  },
};

const baseURL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

const api = axios.create({ baseURL });

api.interceptors.request.use((config) => {
  const token = tokenStore.getAccess();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Single in-flight refresh, shared by every request that hits a 401 at the
// same time — otherwise 5 parallel expired-token requests would each try to
// rotate the refresh token and only the first would win (rotation invalidates
// the rest, see backend's RefreshToken theft-detection).
let refreshPromise = null;

async function refreshTokenPair() {
  const refreshToken = tokenStore.getRefresh();
  if (!refreshToken) throw new Error("No refresh token stored");
  const { data } = await axios.post(`${baseURL}/auth/refresh`, { refreshToken });
  tokenStore.set(data.data.accessToken, data.data.refreshToken);
  return data.data.accessToken;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const isAuthRoute = original?.url?.includes("/auth/login") || original?.url?.includes("/auth/refresh");

    if (status === 401 && !original._retried && !isAuthRoute && tokenStore.getRefresh()) {
      original._retried = true;
      try {
        refreshPromise = refreshPromise || refreshTokenPair();
        const newAccessToken = await refreshPromise;
        refreshPromise = null;
        original.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(original);
      } catch (refreshErr) {
        refreshPromise = null;
        tokenStore.clear();
        window.location.href = "/login";
        return Promise.reject(refreshErr);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
