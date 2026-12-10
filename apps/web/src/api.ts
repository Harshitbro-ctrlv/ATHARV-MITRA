/// <reference types="vite/client" />
export const apiBase = import.meta.env.VITE_API_BASE_URL || "/api/v1";
export const catalogueOnly =
  import.meta.env.MODE === "vercel" && !import.meta.env.VITE_API_BASE_URL;
