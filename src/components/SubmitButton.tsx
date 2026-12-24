'use client';
import type {ReactNode} from 'react';
import {useFormStatus} from 'react-dom';

/** Submit button that cannot be pressed twice while the form is being sent. */
export default function SubmitButton({children, busy, className}: {children: ReactNode; busy: string; className?: string}) {
  const {pending} = useFormStatus();
  return <button className={className} disabled={pending}>{pending ? busy : children}</button>;
}
