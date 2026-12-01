import type { ReactNode } from 'react';

import styles from './StatusMessage.module.css';

type StatusMessageProps = {
  title: string;
  tone?: 'neutral' | 'error';
  children: ReactNode;
  action?: ReactNode;
};

/** Empty and error states: what happened and what the reader can do next. */
export function StatusMessage({ title, tone = 'neutral', children, action }: StatusMessageProps) {
  return (
    <div
      className={tone === 'error' ? styles.error : styles.neutral}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <h2 className={styles.title}>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
