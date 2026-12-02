import type { ReactNode } from 'react';

import styles from './StatusMessage.module.css';

type StatusMessageProps = {
  title: string;
  /** `warning` keeps the page usable; `error` replaces the content it explains. */
  tone?: 'neutral' | 'warning' | 'error';
  children: ReactNode;
  action?: ReactNode;
};

/** Empty, warning and error states: what happened and what the reader can do next. */
export function StatusMessage({ title, tone = 'neutral', children, action }: StatusMessageProps) {
  return (
    <div className={styles[tone]} role={tone === 'error' ? 'alert' : 'status'}>
      <h2 className={styles.title}>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
