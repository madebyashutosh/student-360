export interface SectionPosition {
  id: string;
  /** Distance of the heading's top edge from the viewport top. */
  top: number;
}

/**
 * The active section is the last heading that has reached the activation line (just below the sticky
 * header). Above the first heading nothing is active; at the very bottom the last section wins so
 * short final sections can still be highlighted.
 */
export function pickActiveSection(sections: SectionPosition[], activationLine: number, atBottom: boolean): string | null {
  if (sections.length === 0) return null;
  if (atBottom) return sections[sections.length - 1].id;
  let active: string | null = null;
  for (const section of sections) {
    if (section.top <= activationLine) active = section.id;
    else break;
  }
  return active;
}
