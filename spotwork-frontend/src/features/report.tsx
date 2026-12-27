'use client';

import { ReportPage } from '@/shared/work/reports';

export const Report = ({ id }: { id: string }) => <ReportPage id={id} linked changeHref={(date) => `/reports?date=${date}`} />;
