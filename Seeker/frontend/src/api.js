const BASE_URL = process.env.REACT_APP_API_URL || "/api";

export const getToken = () => localStorage.getItem("token");
export const getUser = () => JSON.parse(localStorage.getItem("user") || "null");

const withJsonHeaders = (options = {}) => {
  const headers = { ...(options.headers || {}) };

  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  return headers;
};

export const authFetch = async (url, options = {}) => {
  const token = getToken();

  return fetch(`${BASE_URL}${url}`, {
    ...options,
    headers: {
      ...withJsonHeaders(options),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
};

export const publicFetch = async (url, options = {}) => {
  return fetch(`${BASE_URL}${url}`, {
    ...options,
    headers: withJsonHeaders(options),
  });
};

export const fileToDataUrl = (file) => {
  if (!file) return Promise.resolve("");

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
};
