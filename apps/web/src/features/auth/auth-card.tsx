import type { ReactNode } from 'react';

interface AuthCardProps {
  readonly title: string;
  readonly text?: string;
  readonly children: ReactNode;
}

export function AuthCard({ title, text, children }: AuthCardProps) {
  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {text !== undefined && <p className="text-muted mt-1.5">{text}</p>}
      </div>
      {children}
    </div>
  );
}
