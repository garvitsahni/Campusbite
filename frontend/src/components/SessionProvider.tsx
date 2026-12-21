import { useCallback, useMemo, useState, type ReactNode } from "react";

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
