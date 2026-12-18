import type { LabReportDto } from '@flux/shared';
import type { AuthUser } from '../auth/auth.types';
import { assertCanEdit, fieldLevel } from '../auth/field-access';

/** A lab report as this user may see it (M26): hidden publish note and review comments. */
export function redactReport(user: AuthUser, report: LabReportDto): LabReportDto {
  const noteHidden = fieldLevel(user, 'lab-report', 'publishNote') === 'hidden';
  const commentsHidden = fieldLevel(user, 'lab-report', 'reviewComments') === 'hidden';
  if (!noteHidden && !commentsHidden) return report;
  return {
    ...report,
    published: report.published && {
      ...report.published,
      note: noteHidden ? null : report.published.note,
    },
    reviews: commentsHidden ? report.reviews.map((r) => ({ ...r, comment: null })) : report.reviews,
  };
}

/** Publishing with a note needs Edit on the publish note. */
export function assertCanWritePublishNote(user: AuthUser, note: string | null | undefined): void {
  if (note) assertCanEdit(user, 'lab-report', [{ field: 'publishNote', path: 'note' }]);
}
