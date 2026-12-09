"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api/client";

export interface EligibleFacultyQuery {
  subjectId: string;
  divisionId: string;
  academicYear: string;
}

/** Faculty the server will accept for a subject, division and academic year. Empty until all three are known. */
export function useEligibleFaculty(query: EligibleFacultyQuery | null): { faculty: { id: string; name: string }[]; loading: boolean } {
  const key = query && query.subjectId && query.divisionId && query.academicYear ? `${query.subjectId}|${query.divisionId}|${query.academicYear}` : null;
  const [loaded, setLoaded] = useState<{ key: string; faculty: { id: string; name: string }[] } | null>(null);

  useEffect(() => {
    if (!key) return;
    const [subjectId, divisionId, academicYear] = key.split("|");
    let live = true;
    apiRequest<{ id: string; name: string }[]>(`/api/v1/academic-operations/eligible-faculty?${new URLSearchParams({ subjectId, divisionId, academicYear })}`, "GET")
      .then((faculty) => live && setLoaded({ key, faculty }))
      .catch(() => live && setLoaded({ key, faculty: [] }));
    return () => {
      live = false;
    };
  }, [key]);

  if (!key) return { faculty: [], loading: false };
  return loaded?.key === key ? { faculty: loaded.faculty, loading: false } : { faculty: [], loading: true };
}
