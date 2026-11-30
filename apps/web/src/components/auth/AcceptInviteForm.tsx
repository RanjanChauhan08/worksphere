'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { postJson } from '@/lib/api-client';
import { Field, inputClassName } from '@/components/forms/Field';
import { FormAlert } from '@/components/forms/FormAlert';
import { SubmitButton } from '@/components/forms/SubmitButton';

const schema = z.object({
  name: z.string().trim().max(120),
  password: z.string().min(10, 'Use at least 10 characters.').max(128),
});
type Input = z.infer<typeof schema>;

export function AcceptInviteForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Input>({ resolver: zodResolver(schema), defaultValues: { name: '', password: '' } });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const res = await postJson<{ redirectTo: string }>('/api/auth/accept-invite', {
      token,
      password: v.password,
      ...(v.name ? { name: v.name } : {}),
    });
    if (!res.ok) return setError(res.error.message);
    router.replace(res.data.redirectTo);
    router.refresh();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormAlert message={error} />
      <Field id="invite-name" label="Your name" hint="Leave empty if you already have an account." error={errors.name?.message}>
        {(a) => <input {...a} {...register('name')} autoComplete="name" className={inputClassName} />}
      </Field>
      <Field id="invite-password" label="Password" error={errors.password?.message} required>
        {(a) => <input {...a} {...register('password')} type="password" autoComplete="new-password" className={inputClassName} />}
      </Field>
      <SubmitButton pending={isSubmitting} pendingLabel="Joining…">
        Join organization
      </SubmitButton>
    </form>
  );
}
