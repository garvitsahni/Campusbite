import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import type { Student } from "../lib/api";
import {
  clearStoredSession,
  readStoredStudent,
  SessionContext,
  storeSession,
  updateStoredStudent,
  type SessionContextValue,
} from "../lib/session";

/**
 * Holds the signed-in student for the whole app. The token itself lives in the
 * API client's storage (`cb_token`); the student snapshot is cached alongside it
 * so Home/Discover can call campus-scoped endpoints without another request.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [student, setStudent] = useState<Student | null>(() => readStoredStudent());

  // The API client transparently re-verifies stale tokens and announces the
  // result; when the stored email can no longer be verified, the session ends.
  useEffect(() => {
    const handleLost = () => setStudent(null);
    const handleRefreshed = (event: Event) => {
      const detail = (event as CustomEvent<Student>).detail;
      if (detail) setStudent(detail);
    };
    window.addEventListener("cb:session-lost", handleLost);
    window.addEventListener("cb:session-refreshed", handleRefreshed);
    return () => {
      window.removeEventListener("cb:session-lost", handleLost);
      window.removeEventListener("cb:session-refreshed", handleRefreshed);
    };
  }, []);

  const signIn = useCallback((nextStudent: Student, token: string) => {
    storeSession(nextStudent, token);
    setStudent(nextStudent);
  }, []);

  const updateStudent = useCallback((nextStudent: Student) => {
    updateStoredStudent(nextStudent);
    setStudent(nextStudent);
  }, []);

  const signOut = useCallback(() => {
    clearStoredSession();
    setStudent(null);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({ student, signIn, updateStudent, signOut }),
    [student, signIn, updateStudent, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
