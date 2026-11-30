import { PageHeader } from '@/components/layout/PageHeader';
import { AuditLog } from '@/components/data/AuditLog';

export const metadata = { title: 'Audit log · WorkSphere' };

export default function AuditPage() {
  return (
    <>
      <PageHeader title="Audit log" description="Every important change, who made it and when. Records cannot be edited or deleted." />
      <AuditLog />
    </>
  );
}
