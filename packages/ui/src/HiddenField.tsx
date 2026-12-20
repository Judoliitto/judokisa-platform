export interface HiddenFieldProps {
  name: string;
  value: string;
}

/** A hidden form value, e.g. to keep a page's state when a GET form is sent. */
export function HiddenField({ name, value }: HiddenFieldProps) {
  return <input type="hidden" name={name} value={value} />;
}
