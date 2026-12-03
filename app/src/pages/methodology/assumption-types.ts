/**
 * What a published assumption is.
 *
 * Separate from the table that fills it so the type can be imported by a test that
 * only asserts wording, without pulling in the config-derived formatting.
 */
export type Assumption = {
  readonly id: string;
  /** The assumption, as a statement of fact about the model. */
  readonly assumption: string;
  /** Why the data source or the model forces it. */
  readonly why: string;
  /** What changes about the numbers if it is wrong. */
  readonly consequence: string;
};
