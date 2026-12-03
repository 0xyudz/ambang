/**
 * What one published limitation is.
 *
 * Separate from the list that fills it so a test can assert wording without pulling
 * in the config-derived formatting, and so the component that renders them has no
 * reason to import the config.
 */
export type Limitation = {
  readonly id: string;
  /** The gap, stated as a fact. */
  readonly gap: string;
  /** What it does to the numbers on screen. */
  readonly consequence: string;
};
