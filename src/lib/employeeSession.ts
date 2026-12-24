const STORAGE_KEY = "pos_employee_session";

export function getEmployeeSessionToken(): string | null {
  return typeof window === "undefined" ? null : window.sessionStorage.getItem(STORAGE_KEY);
}

export function setEmployeeSessionToken(token: string) {
  window.sessionStorage.setItem(STORAGE_KEY, token);
}

export function clearEmployeeSessionToken() {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(STORAGE_KEY);
}
