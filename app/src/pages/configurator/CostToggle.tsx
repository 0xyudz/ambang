/**
 * The cost toggle.
 *
 * On by default, because a net that silently excludes costs is the most
 * misleading number this product could show. The label underneath says what the
 * costs are, so turning it off is an informed choice rather than a way to make
 * the number look better.
 *
 * The costs toggle on the result screen depends on users knowing this
 * toggle exists, which is why it is here and not buried in a settings panel.
 */
export function CostToggle({
  checked,
  onChange,
}: {
  readonly checked: boolean;
  readonly onChange: (include: boolean) => void;
}) {
  return (
    <div className="field">
      <label className="toggle" htmlFor="costs">
        <input
          id="costs"
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>
          Include costs <span className="field__flag">Optional</span>
        </span>
      </label>
      <p className="field__note">
        Entry and exit cost, slippage, and rebalancing. Turn it off to see the fee before costs are
        charged — never as a net you can keep.
      </p>
    </div>
  );
}
