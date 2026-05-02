const BASE_URL = "http://localhost:5000/api";

export const getToken = () => localStorage.getItem("token");
export const getUser  = () => JSON.parse(localStorage.getItem("user") || "null");

// Authenticated fetch helper
export const authFetch = async (url, options = {}) => {
  const token = getToken();
  return fetch(`${BASE_URL}${url}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}), // ✅ Correct Bearer format
      ...(options.headers || {}),
    },
  });
};

// Public fetch helper (no token)
export const publicFetch = async (url, options = {}) => {
  return fetch(`${BASE_URL}${url}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
};