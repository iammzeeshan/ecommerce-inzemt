import { normalizeApiBaseUrl, validateProductionApiUrl } from "./apiConfig";

const configuredApiUrl = import.meta.env.VITE_API_URL;
export const API_BASE_URL = import.meta.env.PROD
    ? validateProductionApiUrl(configuredApiUrl)
    : normalizeApiBaseUrl(configuredApiUrl);
