'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@/lib/validation/auth';
import { postJson } from '@/lib/api-client';
import { Field, inputClassName } from '@/components/forms/Field';
import { FormAlert } from '@/components/forms/FormAlert';
import { SubmitButton } from '@/components/forms/SubmitButton';

export function LoginForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const result = await postJson<{ redirectTo: string }>('/api/auth/login', values);
    if (!result.ok) {
      setServerError(result.error.message);
      return;
    }
    router.replace(result.data.redirectTo);
    router.refresh();
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormAlert message={serverError} />
      <Field id="email" label="Email" error={errors.email?.message} required>
        {(a11y) => <input {...a11y} {...register('email')} type="email" autoComplete="email" className={inputClassName} />}
      </Field>
      <Field id="password" label="Password" error={errors.password?.message} required>
        {(a11y) => <input {...a11y} {...register('password')} type="password" autoComplete="current-password" className={inputClassName} />}
      </Field>
      <SubmitButton pending={isSubmitting} pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}
