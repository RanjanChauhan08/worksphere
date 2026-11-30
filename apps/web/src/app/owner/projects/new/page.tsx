import { PageHeader } from '@/components/layout/PageHeader';
import { CreateProjectForm } from '@/components/projects/CreateProjectForm';

export const metadata = { title: 'New project · WorkSphere' };

export default function NewProjectPage() {
  return (
    <>
      <PageHeader title="New project" description="The server validates and authorizes this form, and saves the project in PostgreSQL." />
      <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <CreateProjectForm />
      </div>
    </>
  );
}
