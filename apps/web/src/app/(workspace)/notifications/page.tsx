import { PageHeader } from '@/components/layout/PageHeader';
import { NotificationsList } from '@/components/data/NotificationsList';

export const metadata = { title: 'Notifications · WorkSphere' };

export default function NotificationsPage() {
  return (
    <>
      <PageHeader title="Notifications" />
      <NotificationsList />
    </>
  );
}
