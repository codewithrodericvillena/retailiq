import { useId, type ComponentProps } from 'react';

import styles from './Field.module.css';

type Option = { value: string; label: string };

type SelectFieldProps = Omit<ComponentProps<'select'>, 'onChange'> & {
  label: string;
  options: readonly Option[];
  onValueChange: (value: string) => void;
};

export function SelectField({ label, options, onValueChange, ...properties }: SelectFieldProps) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className={styles.control}
        onChange={(event) => onValueChange(event.target.value)}
        {...properties}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

type DateFieldProps = Omit<ComponentProps<'input'>, 'onChange' | 'type'> & {
  label: string;
  onValueChange: (value: string) => void;
};

export function DateField({ label, onValueChange, ...properties }: DateFieldProps) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="date"
        className={styles.control}
        onChange={(event) => onValueChange(event.target.value)}
        {...properties}
      />
    </div>
  );
}
