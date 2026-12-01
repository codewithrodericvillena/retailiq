import type { ComponentProps } from 'react';

import styles from './Button.module.css';

export function Button({ type = 'button', ...properties }: ComponentProps<'button'>) {
  return <button type={type} className={styles.button} {...properties} />;
}
