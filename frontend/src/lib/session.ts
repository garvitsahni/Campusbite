import { createContext, useContext } from "react";

import {
  clearAuthToken,
  getAuthToken,
  setAuthToken,
  STUDENT_STORAGE_KEY as STUDENT_KEY,
  type Student,
} from "./api";

export interface SessionContextValue {
  /** The signed-in student from onboarding, or null when signed out. */
  student: Student | null;
  /** Persist the student + auth token after simulated email verification or profile creation. */
  signIn: (student: Student, token: string) => void;
  /** Replace the cached student after a profile/preferences update. */
  updateStudent: (student: Student) => void;
  /** Forget the stored student + token (used by "Start over" on the More page). */
  signOut: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error("useSession must be used inside <SessionProvider>");
  }
  return value;
}

/** Read the cached student only when a matching auth token is present. */
export function readStoredStudent(): Student | null {
  try {
    if (!getAuthToken()) return null;
    const raw = localStorage.getItem(STUDENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Student> | null;
    if (
      !parsed ||
      typeof parsed.id !== "number" ||
      typeof parsed.campus_id !== "number" ||
      typeof parsed.name !== "string" ||
      typeof parsed.email !== "string"
    ) {
      return null;
    }
    return parsed as Student;
  } catch {
    return null;
  }
}

export function storeSession(student: Student, token: string): void {
  setAuthToken(token);
  try {
    localStorage.setItem(STUDENT_KEY, JSON.stringify(student));
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}

/** Persist an updated student snapshot without touching the auth token. */
export function updateStoredStudent(student: Student): void {
  try {
    localStorage.setItem(STUDENT_KEY, JSON.stringify(student));
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}

export function clearStoredSession(): void {
  clearAuthToken();
  try {
    localStorage.removeItem(STUDENT_KEY);
  } catch {
    /* ignore */
  }
}
