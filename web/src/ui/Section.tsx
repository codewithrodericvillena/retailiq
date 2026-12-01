import { useId, type ReactNode } from 'react';

import styles from './Section.module.css';

type SectionProps = { title: string; actions?: ReactNode; children: ReactNode };

/** A titled part of a page, set apart by a rule and space rather than a box. */
export function Section({ title, actions, children }: SectionProps) {
  const headingId = useId();
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          {title}
        </h2>
        {actions}
      </header>
      {children}
    </section>
  );
}
